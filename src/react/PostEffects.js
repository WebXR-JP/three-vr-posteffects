import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { NoToneMapping } from 'three';

import { applyOverrides, applyPreset, createEffects, VRPostEffects } from '../index.js';

function isPresetSpecified( preset ) {

	return preset !== undefined && preset !== null && preset !== '';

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
 * @param {Object} props
 * @param {string} [props.preset] - One of PRESETS. When omitted, the internal chain is
 *   initialised with every effect `enabled: false` and only `config` enables effects.
 * @param {Object} [props.config] - Partial per-effect overrides (`{ bloom: { enabled: true, strength: 1.2 } }`).
 *   Memoize this object if you also edit effects imperatively.
 * @param {Array} [props.effects] - Custom chain from `createEffects()` or effect instances.
 *   When omitted a default chain is created once.
 * @param {boolean} [props.enabled=true] - Global bypass; restores individual enabled flags.
 * @param {boolean} [props.manageToneMapping=true] - Keep `renderer.toneMapping = NoToneMapping`
 *   while a ToneMappingEffect is active.
 * @param {(effects: Array, manager: VRPostEffects) => void} [props.onReady]
 */
export const PostEffects = forwardRef( function PostEffects( props, ref ) {

	const {
		preset,
		config,
		effects: effectsProp,
		enabled = true,
		manageToneMapping = true,
		onReady
	} = props;

	const gl = useThree( ( state ) => state.gl );
	const invalidate = useThree( ( state ) => state.invalidate );

	// Create the fallback chain lazily, and only when a custom chain is not used.
	const fallback = useMemo(
		() => ( effectsProp == null ? createEffects() : null ),
		[ effectsProp == null ]
	);

	const effects = effectsProp ?? fallback;

	const managerRef = useRef( null );
	const onReadyRef = useRef( onReady );
	onReadyRef.current = onReady;

	// Latest props for the install effect, so a re-install (StrictMode, HMR,
	// renderer change) starts from the correct preset/config state.
	const latestRef = useRef( { preset, config, effectsProp } );
	latestRef.current = { preset, config, effectsProp };

	// Install/detach. Detaching keeps the effects alive for StrictMode and HMR.
	useEffect( () => {

		if ( effects === null ) return undefined;

		const latest = latestRef.current;

		// Configure before installing so the very first rendered frame already
		// has the requested state (no flash of the default preset).
		if ( isPresetSpecified( latest.preset ) ) {

			applyPreset( effects, latest.preset );

		} else if ( latest.effectsProp == null ) {

			for ( const effect of effects ) effect.enabled = false;

		}

		if ( latest.config != null ) applyOverrides( effects, latest.config );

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
			invalidate?.();

		}
	} ), [ effects, invalidate ] );

	return null;

} );
