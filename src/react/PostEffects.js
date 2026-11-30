import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { NoToneMapping } from 'three';

import { applyOverrides, applyPreset, createEffects, VRPostEffects } from '../index.js';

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
 * @param {string} [props.preset] - One of PRESETS. Applied when it changes.
 * @param {Object} [props.config] - Partial per-effect overrides (`{ bloom: { strength: 1.2 } }`).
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
		() => ( effectsProp === undefined ? createEffects() : null ),
		[ effectsProp === undefined ]
	);

	const effects = effectsProp ?? fallback;

	const managerRef = useRef( null );
	const onReadyRef = useRef( onReady );
	onReadyRef.current = onReady;

	// Install/detach. Detaching keeps the effects alive for StrictMode and HMR.
	useEffect( () => {

		if ( effects === null ) return undefined;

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
	useEffect( () => {

		if ( effects === null ) return;
		if ( preset === undefined && config === undefined ) return;

		const manager = managerRef.current;

		manager?.setBypassed( false );

		if ( preset !== undefined ) applyPreset( effects, preset );
		if ( config !== undefined ) applyOverrides( effects, config );

		if ( enabled === false ) manager?.setBypassed( true );
		else manager?.refresh();

		invalidate?.();

	}, [ effects, preset, config, invalidate ] ); // `enabled` is handled by the effect below.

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
