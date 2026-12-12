import {
	BufferGeometry,
	Float32BufferAttribute,
	Mesh,
	NoBlending,
	OrthographicCamera,
	ShaderMaterial,
	UniformsUtils
} from 'three';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

import { fullscreenVertexShader } from '../core/shaderChunks.js';

const geometry = new BufferGeometry();
geometry.setAttribute( 'position', new Float32BufferAttribute( [ - 1, 3, 0, - 1, - 1, 0, 3, - 1, 0 ], 3 ) );
geometry.setAttribute( 'uv', new Float32BufferAttribute( [ 0, 2, 0, 0, 2, 0 ], 2 ) );

const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
const mesh = new Mesh( geometry, null );
mesh.frustumCulled = false;

/**
 * FXAA has no tunable options; this alias exists so every effect exposes an
 * options type consistently. The constructor accepts (and ignores) it.
 *
 * @typedef {{}} FXAAOptions
 */

/**
 * FXAA implemented with three's FXAAShader. It is intended to run after the
 * display transform (ToneMappingEffect) and before the final output encode.
 */
export class FXAAEffect {

	/** @type {(options?: FXAAOptions) => FXAAEffect} */
	constructor() {

		this.name = 'FXAA';
		this.key = 'fxaa';

		this.enabled = true;
		this.needsSwap = true;
		this.needsDepthTexture = false;

		this.material = new ShaderMaterial( {
			name: 'FXAA',
			uniforms: UniformsUtils.clone( FXAAShader.uniforms ),
			vertexShader: fullscreenVertexShader,
			fragmentShader: FXAAShader.fragmentShader,
			depthTest: false,
			depthWrite: false,
			blending: NoBlending,
			toneMapped: false
		} );

	}

	/** @type {(width: number, height: number) => void} */
	setSize( /* width, height */ ) {}

	/**
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {import('three').WebGLRenderTarget} writeBuffer
	 * @param {import('three').WebGLRenderTarget} readBuffer
	 */
	render( renderer, writeBuffer, readBuffer ) {

		const uniforms = this.material.uniforms;

		uniforms.tDiffuse.value = readBuffer.texture;
		uniforms.resolution.value.set( 1 / readBuffer.width, 1 / readBuffer.height );

		renderer.setRenderTarget( writeBuffer );
		mesh.material = this.material;
		renderer.render( mesh, camera );

	}

	dispose() {

		this.material.dispose();

	}

}
