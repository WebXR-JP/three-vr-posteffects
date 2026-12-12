import { Color, HalfFloatType, NoBlending, ShaderMaterial, WebGLRenderTarget } from 'three';

import { PostEffect } from '../core/PostEffect.js';
import { copyFragmentShader } from '../core/shaderChunks.js';

const compositeShader = /* glsl */ `
uniform sampler2D uTexture;
uniform sampler2D uOld;
uniform float uDamp;
varying vec2 vUv;

void main() {

	vec4 oldTexel = texture2D( uOld, vUv );
	vec4 newTexel = texture2D( uTexture, vUv );

	// Fade only pixels that were bright enough; this prevents dark noise from
	// accumulating in the history buffer (same rule as three's AfterImageNode).
	vec4 mask = max( sign( oldTexel - vec4( 0.1 ) ), vec4( 0.0 ) );
	oldTexel *= uDamp * mask;

	gl_FragColor = max( newTexel, oldTexel );

}
`;

/**
 * @typedef {Object} AfterimageOptions
 * @property {number} [damp]
 */

/**
 * Frame-trail effect. History is kept in its own full-size buffer, so it works
 * unchanged on a side-by-side stereo target (each eye keeps its own history).
 */
export class AfterimageEffect extends PostEffect {

	/**
	 * @param {AfterimageOptions} [options]
	 */
	constructor( { damp = 0.85 } = {} ) {

		super( {
			name: 'Afterimage',
			key: 'afterimage',
			fragmentShader: compositeShader,
			uniforms: {
				uOld: { value: null },
				uDamp: { value: damp }
			}
		} );

		this.damp = damp;

		const options = { type: HalfFloatType, depthBuffer: false, stencilBuffer: false };

		/** @private @type {WebGLRenderTarget} */
		this._history = new WebGLRenderTarget( 1, 1, options );
		this._history.texture.name = 'Afterimage.history';

		/** @private @type {ShaderMaterial} */
		this._copyMaterial = new ShaderMaterial( {
			name: 'Afterimage.copy',
			uniforms: {
				uTexture: { value: null }
			},
			vertexShader: this.material.vertexShader,
			fragmentShader: copyFragmentShader,
			depthTest: false,
			depthWrite: false,
			blending: NoBlending,
			toneMapped: false
		} );

		/** @private @type {boolean} */
		this._needsReset = true;
		/** @private @type {Color} */
		this._clearColor = new Color();

	}

	/**
	 * Clears the trail. Call this after teleporting the camera or entering XR.
	 */
	reset() {

		this._needsReset = true;

	}

	/**
	 * @param {number} width
	 * @param {number} height
	 */
	setSize( width, height ) {

		super.setSize( width, height );

		this._history.setSize( width, height );
		this._needsReset = true;

	}

	/**
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {import('three').WebGLRenderTarget} writeBuffer
	 * @param {import('three').WebGLRenderTarget} readBuffer
	 */
	render( renderer, writeBuffer, readBuffer ) {

		const uniforms = this.material.uniforms;

		uniforms.uDamp.value = this.damp;
		uniforms.uOld.value = this._history.texture;
		uniforms.uStereo.value = this.resolveStereo( renderer, readBuffer.width ) ? 1 : 0;

		if ( this._needsReset === true ) {

			const clearColor = renderer.getClearColor( this._clearColor );
			const clearAlpha = renderer.getClearAlpha();

			renderer.setRenderTarget( this._history );
			renderer.setClearColor( 0x000000, 0 );
			renderer.clear();

			renderer.setClearColor( clearColor, clearAlpha );
			this._needsReset = false;

		}

		this.renderPass( renderer, this.material, writeBuffer, readBuffer.texture, readBuffer.width, readBuffer.height );

		// Store the new result as the next frame's history.
		this.renderPass( renderer, this._copyMaterial, this._history, writeBuffer.texture, writeBuffer.width, writeBuffer.height );

	}

	dispose() {

		super.dispose();

		this._history.dispose();
		this._copyMaterial.dispose();

	}

}
