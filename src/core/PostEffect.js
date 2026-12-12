import {
	BufferGeometry,
	Float32BufferAttribute,
	Mesh,
	NoBlending,
	OrthographicCamera,
	ShaderMaterial,
	Vector2
} from 'three';

import { fullscreenVertexShader, stereoChunk } from './shaderChunks.js';

// A single full-screen triangle shared by every effect.
const geometry = new BufferGeometry();
geometry.setAttribute( 'position', new Float32BufferAttribute( [ - 1, 3, 0, - 1, - 1, 0, 3, - 1, 0 ], 3 ) );
geometry.setAttribute( 'uv', new Float32BufferAttribute( [ 0, 2, 0, 0, 2, 0 ], 2 ) );

const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
const mesh = new Mesh( geometry, null );
mesh.frustumCulled = false;

/**
 * Options for {@link PostEffect}.
 *
 * @typedef {Object} PostEffectOptions
 * @property {string} [name] - Human readable name (also used for RenderInfo).
 * @property {string} [key] - Preset key, e.g. `'bloom'`.
 * @property {string} fragmentShader - Fragment shader (without the stereo chunk).
 * @property {Record<string, import('three').IUniform>} [uniforms] - Extra uniforms.
 * @property {boolean} [needsSwap=true] - Whether the chain should swap buffers after this effect.
 */

/**
 * Any effect that can sit in a `setEffects()` chain. `FXAAEffect` does not
 * extend `PostEffect` (it draws through three's FXAAShader directly), so
 * chain-wide APIs use this union instead of `PostEffect` alone. This is a
 * type-only reference: FXAAEffect.js does not import this module at runtime.
 *
 * @typedef {PostEffect | import('../effects/FXAAEffect.js').FXAAEffect} AnyEffect
 */

/**
 * Base class for an effect compatible with `WebGLRenderer.setEffects()`.
 *
 * Subclasses provide a fragment shader that samples `uTexture` and may add
 * their own uniforms. Multi-pass effects override `render()`.
 */
export class PostEffect {

	/**
	 * @param {PostEffectOptions} options
	 */
	constructor( { name = 'PostEffect', key = '', fragmentShader, uniforms = {}, needsSwap = true } ) {

		this.name = name;
		this.key = key;

		// Contract used by THREE.WebGLRenderer.setEffects().
		this.enabled = true;
		this.needsSwap = needsSwap;
		this.needsDepthTexture = false;

		/**
		 * `'auto'` detects a side-by-side stereo buffer from the XR viewports.
		 * Force `true` for stereo previews or `false` to disable the split.
		 *
		 * @type {boolean|'auto'}
		 */
		this.stereo = 'auto';

		/** @type {Record<string, import('three').IUniform>} */
		this.uniforms = {
			uTexture: { value: null },
			uResolution: { value: new Vector2( 1, 1 ) },
			uStereo: { value: 0 },
			...uniforms
		};

		this.material = new ShaderMaterial( {
			name,
			uniforms: this.uniforms,
			vertexShader: fullscreenVertexShader,
			fragmentShader: stereoChunk + fragmentShader,
			depthTest: false,
			depthWrite: false,
			blending: NoBlending,
			toneMapped: false
		} );

		/** @private @type {Vector2} */
		this._size = new Vector2( 1, 1 );

	}

	/**
	 * Called by the renderer when the output size changes (which includes the
	 * WebXR projection layer size).
	 *
	 * @param {number} width
	 * @param {number} height
	 */
	setSize( width, height ) {

		this._size.set( width, height );
		this.uniforms.uResolution.value.set( width, height );

	}

	/**
	 * Resolves `this.stereo` to a boolean for the current render.
	 *
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {number} width
	 * @returns {boolean}
	 */
	resolveStereo( renderer, width ) {

		if ( this.stereo === true ) return true;
		if ( this.stereo === false ) return false;

		const xr = renderer.xr;

		if ( xr === undefined || xr.isPresenting !== true ) return false;

		const cameras = xr.getCamera().cameras;

		if ( cameras.length !== 2 ) return false;

		// Layered XR targets have a full-size viewport per eye (each eye is its own
		// texture), side-by-side targets have a half-width viewport.
		const viewport = cameras[ 0 ].viewport;

		return viewport !== undefined && viewport.z > 0 && viewport.z < width * 0.75;

	}

	/**
	 * Draws a full-screen pass into `target`.
	 *
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {ShaderMaterial} material
	 * @param {?import('three').WebGLRenderTarget} target
	 * @param {import('three').Texture} texture
	 * @param {number} width
	 * @param {number} height
	 */
	renderPass( renderer, material, target, texture, width, height ) {

		const u = material.uniforms;

		if ( u.uTexture !== undefined ) u.uTexture.value = texture;
		if ( u.uResolution !== undefined ) u.uResolution.value.set( width, height );

		renderer.setRenderTarget( target );
		mesh.material = material;
		renderer.render( mesh, camera );

	}

	/**
	 * Hook for per-frame uniform updates. Runs after `uTexture`/`uResolution`
	 * have been filled in.
	 *
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {import('three').WebGLRenderTarget} readBuffer
	 */
	/** @type {(renderer: import('three').WebGLRenderer, readBuffer: import('three').WebGLRenderTarget) => void} */
	update( /* renderer, readBuffer, deltaTime */ ) {}

	/**
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {import('three').WebGLRenderTarget} writeBuffer
	 * @param {import('three').WebGLRenderTarget} readBuffer
	 */
	render( renderer, writeBuffer, readBuffer ) {

		const uniforms = this.material.uniforms;

		uniforms.uTexture.value = readBuffer.texture;
		uniforms.uResolution.value.set( readBuffer.width, readBuffer.height );
		uniforms.uStereo.value = this.resolveStereo( renderer, readBuffer.width ) ? 1 : 0;

		this.update( renderer, readBuffer );

		renderer.setRenderTarget( writeBuffer );
		mesh.material = this.material;
		renderer.render( mesh, camera );

	}

	dispose() {

		this.material.dispose();

	}

}
