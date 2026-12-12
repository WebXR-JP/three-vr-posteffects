import { Color, HalfFloatType, NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';

import { PostEffect } from '../core/PostEffect.js';
import { stereoChunk } from '../core/shaderChunks.js';

const MAX_GHOSTS = 8;

const sourceShader = /* glsl */ `
uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform vec3 uTint;
varying vec2 vUv;

void main() {

	vec2 t = uTexelSize;

	vec3 color = texture2D( uTexture, vUv ).rgb * 0.2;
	color += texture2D( uTexture, effectClampToEye( vUv + vec2( t.x, t.y ), vUv ) ).rgb * 0.2;
	color += texture2D( uTexture, effectClampToEye( vUv + vec2( - t.x, t.y ), vUv ) ).rgb * 0.2;
	color += texture2D( uTexture, effectClampToEye( vUv + vec2( t.x, - t.y ), vUv ) ).rgb * 0.2;
	color += texture2D( uTexture, effectClampToEye( vUv + vec2( - t.x, - t.y ), vUv ) ).rgb * 0.2;

	float luminance = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	float mask = smoothstep( uThreshold, uThreshold + 0.02, luminance );

	gl_FragColor = vec4( max( color - uThreshold, 0.0 ) * mask * uTint, 1.0 );

}
`;

const flareShader = /* glsl */ `
uniform sampler2D uTexture;
uniform sampler2D uFlare;
uniform float uIntensity;
uniform float uSpacing;
uniform float uAttenuation;
uniform int uGhosts;
varying vec2 vUv;

void main() {

	vec2 local = effectEyeLocalUv( vUv );
	float eye = effectEyeIndex( vUv );

	// Pivot the ghosts around the centre of the current eye.
	vec2 texCoord = vec2( 1.0 ) - local;
	vec2 ghostVec = ( vec2( 0.5 ) - texCoord ) * uSpacing;

	vec3 flare = vec3( 0.0 );

	for ( int i = 0; i < ${MAX_GHOSTS}; i ++ ) {

		if ( i >= uGhosts ) break;

		vec2 sampleLocal = fract( texCoord + ghostVec * float( i ) );
		vec2 sampleUv = effectFullUv( eye, sampleLocal );

		float d = distance( sampleLocal, vec2( 0.5 ) );
		float weight = pow( max( 1.0 - d, 0.0 ), uAttenuation );

		flare += texture2D( uFlare, sampleUv ).rgb * weight;

	}

	vec4 base = texture2D( uTexture, vUv );

	gl_FragColor = vec4( base.rgb + flare * uIntensity, base.a );

}
`;

/**
 * @typedef {Object} LensFlareOptions
 * @property {number} [intensity]
 * @property {number} [threshold]
 * @property {number} [spacing]
 * @property {number} [attenuation]
 * @property {number} [ghosts]
 * @property {import('three').ColorRepresentation} [tint]
 * @property {number} [downSampleRatio]
 * @property {?import('./BloomEffect.js').BloomEffect} [source]
 */

/**
 * Screen-space ghost flare. The bright parts of the current HDR image are
 * downsampled, thresholded and then sampled several times along the vector
 * through the eye centre, matching the look of three's TSL LensflareNode.
 */
export class LensFlareEffect extends PostEffect {

	/**
	 * @param {LensFlareOptions} [options]
	 */
	constructor( {
		intensity = 1.0,
		threshold = 0.6,
		spacing = 0.25,
		attenuation = 25,
		ghosts = 4,
		tint = new Color( 1.0, 0.75, 1.0 ),
		downSampleRatio = 4,
		source = null
	} = {} ) {

		const tintColor = tint instanceof Color ? tint.clone() : new Color( tint );

		super( {
			name: 'Lens Flare',
			key: 'lensFlare',
			fragmentShader: flareShader,
			uniforms: {
				uFlare: { value: null },
				uIntensity: { value: intensity },
				uSpacing: { value: spacing },
				uAttenuation: { value: attenuation },
				uGhosts: { value: ghosts }
			}
		} );

		this.intensity = intensity;
		this.threshold = threshold;
		this.spacing = spacing;
		this.attenuation = attenuation;
		this.ghosts = ghosts;
		this.tint = tintColor;
		this.downSampleRatio = downSampleRatio;

		/**
		 * Optional BloomEffect. When set and enabled, the flare is built from the
		 * bloom-only texture (soft, like the reference demo) instead of the raw
		 * scene.
		 *
		 * @type {?import('./BloomEffect.js').BloomEffect}
		 */
		this.source = source;

		/** @private @type {WebGLRenderTarget} */
		this._sourceRT = new WebGLRenderTarget( 1, 1, {
			type: HalfFloatType,
			depthBuffer: false,
			stencilBuffer: false
		} );
		this._sourceRT.texture.name = 'LensFlare.source';

		/** @private @type {ShaderMaterial} */
		this._sourceMaterial = new ShaderMaterial( {
			name: 'LensFlare.source',
			uniforms: {
				uTexture: { value: null },
				uResolution: { value: new Vector2( 1, 1 ) },
				uStereo: { value: 0 },
				uTexelSize: { value: new Vector2( 1, 1 ) },
				uThreshold: { value: threshold },
				uTint: { value: tintColor }
			},
			vertexShader: this.material.vertexShader,
			fragmentShader: stereoChunk + sourceShader,
			depthTest: false,
			depthWrite: false,
			blending: NoBlending,
			toneMapped: false
		} );

	}

	/**
	 * @param {number} width
	 * @param {number} height
	 */
	setSize( width, height ) {

		super.setSize( width, height );

		const ratio = Math.max( 1, this.downSampleRatio );
		this._sourceRT.setSize(
			Math.max( 1, Math.round( width / ratio ) ),
			Math.max( 1, Math.round( height / ratio ) )
		);

	}

	/**
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {import('three').WebGLRenderTarget} writeBuffer
	 * @param {import('three').WebGLRenderTarget} readBuffer
	 */
	render( renderer, writeBuffer, readBuffer ) {

		const stereo = this.resolveStereo( renderer, readBuffer.width ) ? 1 : 0;
		const useBloom = this.source !== null && this.source.enabled !== false;
		const sourceTexture = useBloom ? this.source.bloomTexture : readBuffer.texture;

		this._sourceMaterial.uniforms.uThreshold.value = this.threshold;
		this._sourceMaterial.uniforms.uTint.value.copy( this.tint );
		this._sourceMaterial.uniforms.uTexelSize.value.set( 1 / readBuffer.width, 1 / readBuffer.height );
		this._sourceMaterial.uniforms.uStereo.value = stereo;

		this.renderPass( renderer, this._sourceMaterial, this._sourceRT, sourceTexture, readBuffer.width, readBuffer.height );

		const uniforms = this.material.uniforms;

		uniforms.uFlare.value = this._sourceRT.texture;
		uniforms.uIntensity.value = this.intensity;
		uniforms.uSpacing.value = this.spacing;
		uniforms.uAttenuation.value = this.attenuation;
		uniforms.uGhosts.value = Math.max( 0, Math.min( this.ghosts, MAX_GHOSTS ) );
		uniforms.uStereo.value = stereo;

		this.renderPass( renderer, this.material, writeBuffer, readBuffer.texture, readBuffer.width, readBuffer.height );

	}

	dispose() {

		super.dispose();

		this._sourceRT.dispose();
		this._sourceMaterial.dispose();

	}

}
