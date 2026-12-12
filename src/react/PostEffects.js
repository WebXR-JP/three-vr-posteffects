import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { NoToneMapping, Vector2 } from 'three';

import { applyOverrides, applyPreset, createEffects, DEFAULTS, VRPostEffects } from '../index.js';
import { collectEffectEntries } from './effects.js';

/**
 * Props of `<PostEffects>`.
 *
 * @typedef {Object} PostEffectsProps
 * @property {import('../presets.js').PresetName} [preset] - One of PRESETS. When omitted, the internal chain is initialised with every effect `enabled: false` and only `config` enables effects. Ignored (with a dev warning) when `children` are given.
 * @property {import('../presets.js').EffectOverrides} [config] - Partial per-effect overrides (`{ bloom: { enabled: true, strength: 1.2 } }`). Memoize this object if you also edit effects imperatively. Ignored (with a dev warning) when `children` are given.
 * @property {Array<import('../core/PostEffect.js').AnyEffect>} [effects] - Custom chain from `createEffects()` or effect instances. When omitted a default chain is created once. Ignored when `children` are given (children take precedence, with a dev warning).
 * @property {import('react').ReactNode} [children] - Effect descriptor components (`<Bloom/>`, `<Vignette/>`, …) composing the chain instead of `preset` / `config` / `effects`.
 * @property {boolean} [enabled=true] - Global bypass; restores individual enabled flags.
 * @property {boolean} [manageToneMapping=true] - Keep `renderer.toneMapping = NoToneMapping` while a ToneMappingEffect is active.
 * @property {(effects: Array<import('../core/PostEffect.js').AnyEffect>, manager: import('../index.js').VRPostEffects) => void} [onReady]
 */

/**
 * Imperative handle exposed via `ref` on `<PostEffects>`.
 *
 * @typedef {Object} PostEffectsHandle
 * @property {Array<import('../core/PostEffect.js').AnyEffect>} effects - The currently installed chain.
 * @property {?import('../index.js').VRPostEffects} manager - The installed manager, or `null` before installation / after disposal.
 * @property {(name: import('../presets.js').PresetName) => void} setPreset
 * @property {(value: boolean) => void} setBypassed
 * @property {() => void} refresh
 * @property {() => void} dispose
 */

function isPresetSpecified( preset ) {

	return preset !== undefined && preset !== null && preset !== '';

}

// Bundlers replace `process.env.NODE_ENV` at build time; where no replacement
// happens (native ESM in the browser) `process` is undefined and the warnings
// should still show, so only an explicit production build silences them.
const IS_DEV = ( () => {

	try {

		return process.env.NODE_ENV !== 'production';

	} catch {

		return true;

	}

} )();

// Returns [x, y] for the accepted `center` shapes (array, Vector2, { x, y }).
function toXY( value ) {

	if ( Array.isArray( value ) ) return value.length >= 2 ? [ value[ 0 ], value[ 1 ] ] : null;

	if ( value !== null && typeof value === 'object' && 'x' in value && 'y' in value ) return [ value.x, value.y ];

	return null;

}

function hasAnyComponent( value, components ) {

	return value !== null && typeof value === 'object' && components.some( ( component ) => component in value );

}

function valuesEqual( a, b, key ) {

	if ( Object.is( a, b ) === true ) return true;

	// Only `center` compares by x/y alone (accepting array / Vector2 /
	// { x, y } interchangeably); every other value compares all components
	// it carries, so e.g. a z or b difference is not missed.
	if ( key === 'center' ) {

		const aXY = toXY( a );
		const bXY = toXY( b );

		if ( aXY !== null && bXY !== null ) return Object.is( aXY[ 0 ], bXY[ 0 ] ) && Object.is( aXY[ 1 ], bXY[ 1 ] );

		return false;

	}

	if ( Array.isArray( a ) && Array.isArray( b ) ) {

		return a.length === b.length && a.every( ( value, index ) => Object.is( value, b[ index ] ) );

	}

	if ( hasAnyComponent( a, [ 'x', 'y', 'z' ] ) && hasAnyComponent( b, [ 'x', 'y', 'z' ] ) ) {

		return Object.is( a.x, b.x ) && Object.is( a.y, b.y ) && Object.is( a.z, b.z );

	}

	if ( hasAnyComponent( a, [ 'r', 'g', 'b' ] ) && hasAnyComponent( b, [ 'r', 'g', 'b' ] ) ) {

		return Object.is( a.r, b.r ) && Object.is( a.g, b.g ) && Object.is( a.b, b.b );

	}

	return false;

}

// Single write path for one prop, shared by updates and removal resets.
function applyEffectProp( instance, key, value ) {

	if ( key === 'enabled' ) {

		instance.enabled = value !== false;

	} else if ( key === 'tint' ) {

		if ( instance.tint !== undefined && instance.tint !== null && typeof instance.tint.set === 'function' ) instance.tint.set( value );
		else instance.tint = value;

	} else if ( key === 'mode' ) {

		instance.mode = value;

	} else if ( key === 'center' ) {

		const xy = toXY( value );

		if ( xy !== null && instance.center !== undefined && instance.center !== null && typeof instance.center.set === 'function' ) instance.center.set( xy[ 0 ], xy[ 1 ] );
		else instance.center = value;

	} else {

		instance[ key ] = value;

	}

}

function createChildEffect( entry ) {

	const ctorProps = {};

	for ( const [ key, value ] of Object.entries( entry.props ) ) {

		// `enabled` is applied below and `source` is resolved against the
		// chain in the commit effect; neither is a constructor argument here.
		if ( key === 'enabled' || key === 'source' ) continue;

		if ( key === 'center' ) {

			const xy = toXY( value );
			ctorProps.center = value instanceof Vector2 ? value : ( xy !== null ? new Vector2( xy[ 0 ], xy[ 1 ] ) : value );

			continue;

		}

		ctorProps[ key ] = value;

	}

	const instance = new entry.Ctor( ctorProps );

	if ( 'enabled' in entry.props ) instance.enabled = entry.props.enabled !== false;

	// Plain public fields that constructors do not accept (`stereo`,
	// `autoTime`, …) must be seeded here: the commit diff assumes the
	// construction-time props are already reflected on the instance.
	for ( const [ key, value ] of Object.entries( entry.props ) ) {

		if ( key === 'enabled' || key === 'source' || key === 'tint' || key === 'mode' || key === 'center' || key === 'mips' ) continue;

		if ( ! valuesEqual( instance[ key ], value, key ) ) instance[ key ] = value;

	}

	return instance;

}

function resolveLensFlareSource( entry, index, entries, instanceMap, warnedSources ) {

	if ( 'source' in entry.props ) {

		const value = entry.props.source;

		if ( value === null || value === undefined ) return null;

		if ( typeof value === 'string' ) {

			const target = entries.find( ( candidate ) => candidate.identity === value ) ??
				entries.find( ( candidate ) => candidate.effectKey === value );

			if ( target !== undefined ) {

				const record = instanceMap.get( target.identity );

				return record === undefined ? null : record.instance;

			}

			const warnKey = `${ entry.identity }:${ value }`;

			if ( IS_DEV === true && ! warnedSources.has( warnKey ) ) {

				warnedSources.add( warnKey );

				console.warn(
					`<PostEffects>: <LensFlare source="${ value }"> could not be resolved to a chain entry (by identity or effect key); using the scene as its source.`
				);

			}

			return null;

		}

		return value;

	}

	// Default (as in createEffects): link to the nearest preceding Bloom.
	for ( let i = index - 1; i >= 0; i -- ) {

		if ( entries[ i ].effectKey === 'bloom' ) {

			const record = instanceMap.get( entries[ i ].identity );

			return record === undefined ? null : record.instance;

		}

	}

	return null;

}

/**
 * Installs a post-processing chain on the R3F renderer.
 *
 * Place it anywhere inside `<Canvas>`; it renders nothing itself.
 *
 * ```jsx
 * <Canvas gl={ { outputBufferType: THREE.HalfFloatType } }>
 *   <Scene />
 *   <PostEffects preset="Neon Dream" />
 * </Canvas>
 * ```
 *
 * Alternatively, compose the chain from descriptor children. Child order is
 * render order; instances are reused across reorders and props are applied
 * without rebuilding them:
 *
 * ```jsx
 * <PostEffects enabled={ enabled } manageToneMapping>
 *   <Afterimage damp={ 0.9 } />
 *   <Bloom strength={ 1.8 } />
 *   <ToneMapping mode="ACES" />
 * </PostEffects>
 * ```
 *
 * Props are typed by {@link PostEffectsProps}; the `ref` handle by {@link PostEffectsHandle}.
 */
export const PostEffects = /** @type {import('react').ForwardRefExoticComponent<PostEffectsProps & import('react').RefAttributes<PostEffectsHandle>>} */ ( forwardRef( function PostEffects( props, ref ) {

	const {
		preset,
		config,
		effects: effectsProp,
		children,
		enabled = true,
		manageToneMapping = true,
		onReady
	} = props;

	const gl = useThree( ( state ) => state.gl );
	const invalidate = useThree( ( state ) => state.invalidate );

	// Presence of the `children` key (not its value) selects children mode:
	// `{cond ? <Bloom/> : null}` and `{false}` are explicit empty chains,
	// while preset/config/effects usage has no `children` key at all.
	const childrenMode = 'children' in props;

	// Collect entries during render. Reordering / adding / removing children
	// changes the signature; a plain prop-value change does not.
	const childrenEntries = childrenMode ? collectEffectEntries( children ) : null;
	const chainSignature = childrenMode ? childrenEntries.map( ( entry ) => `${ entry.identity }:${ entry.effectKey }` ).join( '|' ) : '';
	const bloomMipsSignature = childrenMode
		? childrenEntries.map( ( entry ) => entry.effectKey === 'bloom' ? `${ entry.identity }=${ entry.props.mips ?? '' }` : '' ).join( '|' )
		: '';

	const instanceMapRef = useRef( new Map() );
	const prevPropsRef = useRef( new Map() );
	const pendingDisposeRef = useRef( new Set() );
	const warnedRef = useRef( { presetOrConfig: false, effectsProp: false } );
	const warnedSourcesRef = useRef( new Set() );

	if ( childrenMode === true && IS_DEV === true ) {

		if ( ( isPresetSpecified( preset ) === true || config != null ) && warnedRef.current.presetOrConfig === false ) {

			warnedRef.current.presetOrConfig = true;

			console.warn(
				'<PostEffects>: `preset` / `config` are ignored when children are used; ' +
				'set effect values directly via the child component props (e.g. <Bloom strength={ 1.2 } />). ' +
				'Preset support for children is not implemented yet.'
			);

		}

		if ( effectsProp != null && warnedRef.current.effectsProp === false ) {

			warnedRef.current.effectsProp = true;

			console.warn(
				'<PostEffects>: both `effects` and children were given; children take precedence and `effects` is ignored.'
			);

		}

	}

	// Identity-keyed instances, reused across reorders. `mips` is baked into
	// Bloom's shader at construction time, so a `mips` change recreates only
	// that instance; the old one's disposal is deferred to the commit effect.
	const chainEffects = useMemo( () => {

		if ( childrenMode === false ) return [];

		const result = [];

		for ( const entry of childrenEntries ) {

			const mips = entry.effectKey === 'bloom' ? ( entry.props.mips ?? 5 ) : undefined;
			const existing = instanceMapRef.current.get( entry.identity );

			if (
				existing !== undefined &&
				existing.effectKey === entry.effectKey &&
				( entry.effectKey !== 'bloom' || Object.is( existing.mips, mips ) )
			) {

				result.push( existing.instance );

				continue;

			}

			if ( existing !== undefined ) pendingDisposeRef.current.add( existing.instance );

			const instance = createChildEffect( entry );

			instanceMapRef.current.set( entry.identity, { instance, effectKey: entry.effectKey, mips } );
			prevPropsRef.current.set( entry.identity, { ...entry.props } );

			result.push( instance );

		}

		return result;

	}, [ childrenMode ? `${ chainSignature }::${ bloomMipsSignature }` : '' ] );

	// Create the fallback chain lazily, and only when a custom chain is not used.
	const fallback = useMemo(
		() => ( ! childrenMode && effectsProp == null ? createEffects() : null ),
		[ ! childrenMode, effectsProp == null ]
	);

	const effects = childrenMode ? chainEffects : ( effectsProp ?? fallback );

	const managerRef = useRef( null );
	const onReadyRef = useRef( onReady );
	onReadyRef.current = onReady;

	// Latest props for the install effect, so a re-install (StrictMode, HMR,
	// renderer change) starts from the correct preset/config state.
	const latestRef = useRef( { preset, config, effectsProp, childrenMode } );
	latestRef.current = { preset, config, effectsProp, childrenMode };

	// Install/detach. Detaching keeps the effects alive for StrictMode and HMR.
	useEffect( () => {

		if ( effects === null ) return undefined;

		const latest = latestRef.current;

		// Configure before installing so the very first rendered frame already
		// has the requested state (no flash of the default preset). In
		// children mode the instances were built from their props already.
		if ( latest.childrenMode !== true ) {

			if ( isPresetSpecified( latest.preset ) ) {

				applyPreset( effects, latest.preset );

			} else if ( latest.effectsProp == null ) {

				for ( const effect of effects ) effect.enabled = false;

			}

			if ( latest.config != null ) applyOverrides( effects, latest.config );

		}

		const manager = new VRPostEffects( gl, effects, { manageToneMapping } );
		managerRef.current = manager;
		onReadyRef.current?.( effects, manager );
		invalidate?.();

		return () => {

			manager.detach();

			if ( managerRef.current === manager ) managerRef.current = null;

			invalidate?.();

		};

	}, [ gl, effects, manageToneMapping, invalidate ] );

	// Preset/config updates. Restore any bypass first so the preset's enabled
	// flags become the new baseline, then bypass again if needed.
	//
	// Without a preset the internal chain starts from an all-disabled state;
	// `config` is then the only thing that enables effects. A custom `effects`
	// chain keeps the enabled flags its owner set.
	useEffect( () => {

		if ( childrenMode ) return;

		if ( effects === null ) return;

		const manager = managerRef.current;

		manager?.setBypassed( false );

		if ( isPresetSpecified( preset ) ) {

			applyPreset( effects, preset );

		} else if ( effectsProp == null ) {

			for ( const effect of effects ) effect.enabled = false;

		}

		if ( config != null ) applyOverrides( effects, config );

		if ( enabled === false ) manager?.setBypassed( true );
		else manager?.refresh();

		invalidate?.();

	}, [ effects, effectsProp, preset, config, invalidate ] ); // `enabled` is handled by the effect below.

	useEffect( () => {

		managerRef.current?.setBypassed( enabled === false );
		invalidate?.();

	}, [ enabled, effects, gl, invalidate ] );

	// Children-mode prop application (commit only, never during render).
	// Runs after every commit; only values that changed since the last commit
	// are written (removed props reset to defaults), so per-frame setters
	// (e.g. ToneMapping `mode`) are not re-triggered on unrelated re-renders.
	useEffect( () => {

		if ( childrenMode === false ) return;

		const manager = managerRef.current;
		const committedIdentities = new Set( childrenEntries.map( ( entry ) => entry.identity ) );

		let enabledChanged = false;

		for ( const entry of childrenEntries ) {

			const prev = prevPropsRef.current.get( entry.identity );

			if ( prev === undefined ) {

				if ( 'enabled' in entry.props ) enabledChanged = true;

				continue;

			}

			// Effective enabled state: absent prop means the class default
			// (true) in children mode, so removing the prop counts too.
			const prevEnabled = 'enabled' in prev ? prev.enabled !== false : true;
			const nextEnabled = 'enabled' in entry.props ? entry.props.enabled !== false : true;

			if ( prevEnabled !== nextEnabled ) {

				enabledChanged = true;
				break;

			}

		}

		// While bypassed the manager holds the pre-bypass `enabled` snapshot;
		// refresh it around an `enabled` prop change so the new value becomes
		// the value restored on unbypass.
		let bypassLifted = false;

		if ( enabledChanged === true && manager?.isBypassed === true ) {

			manager.setBypassed( false );
			bypassLifted = true;

		}

		let sizeChanged = false;

		childrenEntries.forEach( ( entry, index ) => {

			const record = instanceMapRef.current.get( entry.identity );

			if ( record === undefined ) return;

			const instance = record.instance;
			const prev = prevPropsRef.current.get( entry.identity ) ?? {};

			for ( const [ key, value ] of Object.entries( entry.props ) ) {

				// `source` is resolved below against the whole chain and
				// `mips` only takes effect at construction (see memo above).
				if ( key === 'source' || key === 'mips' ) continue;

				if ( key in prev && valuesEqual( prev[ key ], value, key ) === true ) continue;

				applyEffectProp( instance, key, value );

				if ( key === 'resolutionScale' || key === 'downSampleRatio' ) sizeChanged = true;

			}

			// Removed props reset to their defaults (`enabled` back to the
			// children-mode class default true; `source`/`mips` are handled
			// by the resolver / construction signature respectively).
			for ( const key of Object.keys( prev ) ) {

				if ( key in entry.props ) continue;

				if ( key === 'source' || key === 'mips' ) continue;

				if ( key === 'enabled' ) {

					instance.enabled = true;

					continue;

				}

				const defaults = DEFAULTS[ entry.effectKey ];

				if ( defaults === undefined || ! ( key in defaults ) ) continue;

				applyEffectProp( instance, key, defaults[ key ] );

				if ( key === 'resolutionScale' || key === 'downSampleRatio' ) sizeChanged = true;

			}

			if ( entry.effectKey === 'lensFlare' ) {

				const resolved = resolveLensFlareSource( entry, index, childrenEntries, instanceMapRef.current, warnedSourcesRef.current );

				if ( instance.source !== resolved ) instance.source = resolved;

			}

			prevPropsRef.current.set( entry.identity, { ...entry.props } );

		} );

		// Dispose instances removed by this commit (and Bloom instances
		// replaced for a `mips` change). The new chain is already installed
		// via the manager above, so none of these are live any more.
		for ( const [ identity, record ] of [ ...instanceMapRef.current ] ) {

			if ( ! committedIdentities.has( identity ) ) {

				instanceMapRef.current.delete( identity );
				prevPropsRef.current.delete( identity );
				pendingDisposeRef.current.add( record.instance );

			}

		}

		for ( const instance of pendingDisposeRef.current ) {

			if ( instance.dispose !== undefined ) instance.dispose();

		}

		pendingDisposeRef.current.clear();

		// `refresh()` re-runs `setEffects`/`setSize` (resetting e.g. the
		// Afterimage history), so only enable/size changes may trigger it.
		if ( bypassLifted === true ) {

			manager?.setBypassed( true );

		} else if ( enabledChanged === true || sizeChanged === true ) {

			manager?.refresh();

		}

		invalidate?.();

	} );

	// R3F may change renderer.toneMapping (e.g. the `flat` prop). When the chain
	// owns the display transform, keep the final output pass neutral.
	useFrame( () => {

		const manager = managerRef.current;

		if (
			manager !== null &&
			manager.manageToneMapping === true &&
			manager.hasToneMappingEffect === true &&
			gl.toneMapping !== NoToneMapping
		) {

			gl.toneMapping = NoToneMapping;

		}

	} );

	useImperativeHandle( ref, () => ( {
		effects,
		get manager() {

			return managerRef.current;

		},
		setPreset( name ) {

			if ( effects === null ) return;
			applyPreset( effects, name );
			managerRef.current?.refresh();
			invalidate?.();

		},
		setBypassed( value ) {

			managerRef.current?.setBypassed( value === true );
			invalidate?.();

		},
		refresh() {

			managerRef.current?.refresh();
			invalidate?.();

		},
		dispose() {

			managerRef.current?.dispose();
			managerRef.current = null;

			if ( childrenMode === true ) {

				for ( const instance of pendingDisposeRef.current ) {

					if ( instance.dispose !== undefined ) instance.dispose();

				}

				pendingDisposeRef.current.clear();
				instanceMapRef.current.clear();
				prevPropsRef.current.clear();

			}

			invalidate?.();

		}
	} ), [ effects, chainEffects, invalidate ] );

	return null;

} ) );
