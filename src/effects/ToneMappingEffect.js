import { NoToneMapping } from 'three';

import { PostEffect } from '../core/PostEffect.js';

const fragmentShader = /* glsl */ `
#include <tonemapping_pars_fragment>

uniform sampler2D uTexture;
varying vec2 vUv;

void main() {

	vec4 color = texture2D( uTexture, vUv );

	#if defined( LINEAR_TONE_MAPPING )
		color.rgb = LinearToneMapping( color.rgb );
	#elif defined( REINHARD_TONE_MAPPING )
		color.rgb = ReinhardToneMapping( color.rgb );
	#elif defined( CINEON_TONE_MAPPING )
		color.rgb = CineonToneMapping( color.rgb );
	#elif defined( ACES_FILMIC_TONE_MAPPING )
		color.rgb = ACESFilmicToneMapping( color.rgb );
	#elif defined( AGX_TONE_MAPPING )
		color.rgb = AgXToneMapping( color.rgb );
	#elif defined( NEUTRAL_TONE_MAPPING )
		color.rgb = NeutralToneMapping( color.rgb );
	#endif

	gl_FragColor = color;

}
`;

const DEFINES = {
	Linear: 'LINEAR_TONE_MAPPING',
	Reinhard: 'REINHARD_TONE_MAPPING',
	Cineon: 'CINEON_TONE_MAPPING',
	ACES: 'ACES_FILMIC_TONE_MAPPING',
	AgX: 'AGX_TONE_MAPPING',
	Neutral: 'NEUTRAL_TONE_MAPPING',
	None: null
};

/**
 * Tone mapping curves understood by {@link ToneMappingEffect}.
 *
 * @typedef {'Linear'|'Reinhard'|'Cineon'|'ACES'|'AgX'|'Neutral'|'None'} ToneMappingMode
 */

/**
 * @typedef {Object} ToneMappingOptions
 * @property {ToneMappingMode} [mode]
 * @property {number} [exposure]
 */

/**
 * Optional in-chain tone mapping. Use this when the LDR effects (FXAA,
 * vignette, scanlines, grain) must run after the display transform, like in
 * the reference demo.
 *
 * While this effect is active, set `renderer.toneMapping = NoToneMapping` so
 * the final output pass does not tone map a second time. `VRPostEffects`
 * handles this automatically.
 */
export class ToneMappingEffect extends PostEffect {

	/**
	 * @param {ToneMappingOptions} [options]
	 */
	constructor( { mode = 'ACES', exposure = 1.0 } = {} ) {

		super( {
			name: 'Tone Mapping',
			key: 'toneMapping',
			fragmentShader,
			uniforms: {
				toneMappingExposure: { value: exposure }
			}
		} );

		this.isToneMappingEffect = true;
		/** @private @type {ToneMappingMode} */
		this._mode = 'None';
		this.exposure = exposure;

		this.mode = mode;

	}

	/** @type {ToneMappingMode} */
	get mode() {

		return this._mode;

	}

	/**
	 * @param {ToneMappingMode} value
	 */
	set mode( value ) {

		if ( DEFINES[ value ] === undefined ) {

			throw new Error( `ToneMappingEffect: unknown mode "${ value }". Use one of ${ Object.keys( DEFINES ).join( ', ' ) }.` );

		}

		this._mode = value;
		this.material.defines = {};

		const define = DEFINES[ value ];
		if ( define !== null ) this.material.defines[ define ] = '';
		this.material.needsUpdate = true;

	}

	/**
	 * @param {import('three').WebGLRenderer} [renderer]
	 */
	update( renderer ) {

		if ( this._warned !== true && renderer !== undefined && renderer.toneMapping !== NoToneMapping ) {

			console.warn( 'ToneMappingEffect: renderer.toneMapping must be NoToneMapping while this effect is active (use VRPostEffects or set it manually).' );
			/** @private @type {boolean} */
			this._warned = true;

		}

		this.uniforms.toneMappingExposure.value = this.exposure;

	}

}
