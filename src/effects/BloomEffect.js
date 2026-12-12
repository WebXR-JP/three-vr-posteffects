import { HalfFloatType, NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';

import { PostEffect } from '../core/PostEffect.js';
import { stereoChunk } from '../core/shaderChunks.js';

const BLOOM_FACTORS = [ 1.0, 0.8, 0.6, 0.4, 0.2 ];
const KERNEL_RADII = [ 6, 10, 14, 18, 22 ];
const MAX_KERNEL_TAPS = 11;

const renderTargetOptions = {
	type: HalfFloatType,
	depthBuffer: false,
	stencilBuffer: false
};

const highPassShader = /* glsl */ `
uniform sampler2D uTexture;
uniform float uThreshold;
uniform float uSmoothWidth;
varying vec2 vUv;

void main() {

	vec4 color = texture2D( uTexture, vUv );
	float v = dot( color.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	float alpha = smoothstep( uThreshold, uThreshold + max( uSmoothWidth, 0.0001 ), v );

	gl_FragColor = vec4( color.rgb * alpha, 1.0 );

}
`;

const blurShader = /* glsl */ `
uniform sampler2D uTexture;
uniform vec2 uDirection;
uniform vec2 uTexelSize;
uniform float uCenterWeight;
uniform float uOffsets[ ${MAX_KERNEL_TAPS} ];
uniform float uWeights[ ${MAX_KERNEL_TAPS} ];
uniform int uCount;
varying vec2 vUv;

void main() {

	vec3 sum = texture2D( uTexture, vUv ).rgb * uCenterWeight;

	for ( int i = 0; i < ${MAX_KERNEL_TAPS}; i ++ ) {

		if ( i >= uCount ) break;

		vec2 offset = uDirection * uTexelSize * uOffsets[ i ];

		vec3 a = texture2D( uTexture, effectClampToEye( vUv + offset, vUv ) ).rgb;
		vec3 b = texture2D( uTexture, effectClampToEye( vUv - offset, vUv ) ).rgb;

		sum += ( a + b ) * uWeights[ i ];

	}

	gl_FragColor = vec4( sum, 1.0 );

}
`;

function buildBloomShader( mips ) {

	let declarations = '';
	let samples = '';

	for ( let i = 0; i < mips; i ++ ) {

		declarations += `uniform sampler2D uBloom${ i };\n`;
		samples += `	bloom += texture2D( uBloom${ i }, vUv ).rgb * mix( ${ BLOOM_FACTORS[ i ].toFixed( 1 ) }, ${ ( 1.2 - BLOOM_FACTORS[ i ] ).toFixed( 1 ) }, uRadius );\n`;

	}

	return /* glsl */ `
uniform sampler2D uTexture;
uniform float uStrength;
uniform float uRadius;
${ declarations }
varying vec2 vUv;

void main() {

	vec3 bloom = vec3( 0.0 );
${ samples }
	gl_FragColor = vec4( bloom * uStrength, 1.0 );

}
`;

}

const addShader = /* glsl */ `
uniform sampler2D uTexture;
uniform sampler2D uBloom;
varying vec2 vUv;

void main() {

	vec4 base = texture2D( uTexture, vUv );

	gl_FragColor = vec4( base.rgb + texture2D( uBloom, vUv ).rgb, base.a );

}
`;

/**
 * @typedef {Object} BloomOptions
 * @property {number} [strength]
 * @property {number} [radius]
 * @property {number} [threshold]
 * @property {number} [smoothWidth]
 * @property {number} [resolutionScale]
 * @property {number} [mips]
 */

/**
 * Port of three's TSL `BloomNode`: a smooth luminance high-pass, five
 * progressively downsampled separable Gaussian blurs and a weighted composite.
 *
 * The blur taps are clamped to the current eye when running on a side-by-side
 * stereo buffer so a bright pixel in one eye cannot glow into the other.
 */
export class BloomEffect extends PostEffect {

	/**
	 * @param {BloomOptions} [options]
	 */
	constructor( {
		strength = 0.9,
		radius = 0.5,
		threshold = 0.7,
		smoothWidth = 0.01,
		resolutionScale = 1,
		mips = 5
	} = {} ) {

		const mipCount = Math.max( 1, Math.min( mips, BLOOM_FACTORS.length ) );
		const bloomUniforms = {
			uStrength: { value: strength },
			uRadius: { value: radius }
		};

		for ( let i = 0; i < mipCount; i ++ ) {

			bloomUniforms[ 'uBloom' + i ] = { value: null };

		}

		super( {
			name: 'Bloom',
			key: 'bloom',
			fragmentShader: addShader,
			uniforms: {
				uBloom: { value: null }
			}
		} );

		this.strength = strength;
		this.radius = radius;
		this.threshold = threshold;
		this.smoothWidth = smoothWidth;
		this.resolutionScale = resolutionScale;
		this.mips = mipCount;

		/** @private @type {WebGLRenderTarget} */
		this._brightRT = new WebGLRenderTarget( 1, 1, renderTargetOptions );
		this._brightRT.texture.name = 'Bloom.bright';

		/** @private @type {WebGLRenderTarget} */
		this._bloomRT = new WebGLRenderTarget( 1, 1, renderTargetOptions );
		this._bloomRT.texture.name = 'Bloom.output';

		/** @private @type {ShaderMaterial} */
		this._bloomMaterial = new ShaderMaterial( {
			name: 'Bloom.composite',
			uniforms: {
				uTexture: { value: null },
				uResolution: { value: new Vector2( 1, 1 ) },
				uStereo: { value: 0 },
				...bloomUniforms
			},
			vertexShader: this.material.vertexShader,
			fragmentShader: stereoChunk + buildBloomShader( mipCount ),
			depthTest: false,
			depthWrite: false,
			blending: NoBlending,
			toneMapped: false
		} );

		/** @private @type {ShaderMaterial} */
		this._highPass = new ShaderMaterial( {
			name: 'Bloom.highPass',
			uniforms: {
				uTexture: { value: null },
				uResolution: { value: new Vector2( 1, 1 ) },
				uStereo: { value: 0 },
				uThreshold: { value: threshold },
				uSmoothWidth: { value: smoothWidth }
			},
			vertexShader: this.material.vertexShader,
			fragmentShader: highPassShader,
			depthTest: false,
			depthWrite: false,
			blending: NoBlending,
			toneMapped: false
		} );

		/** @private @type {Array<WebGLRenderTarget>} */
		this._horizontal = [];
		/** @private @type {Array<WebGLRenderTarget>} */
		this._vertical = [];
		/** @private @type {Array<ShaderMaterial>} */
		this._blurMaterials = [];

		for ( let i = 0; i < this.mips; i ++ ) {

			const horizontal = new WebGLRenderTarget( 1, 1, renderTargetOptions );
			horizontal.texture.name = `Bloom.horizontal${ i }`;

			const vertical = new WebGLRenderTarget( 1, 1, renderTargetOptions );
			vertical.texture.name = `Bloom.vertical${ i }`;

			this._horizontal.push( horizontal );
			this._vertical.push( vertical );
			this._blurMaterials.push( this._createBlurMaterial( KERNEL_RADII[ i ] ) );

		}

	}

	get bloomTexture() {

		return this._bloomRT.texture;

	}

	/**
	 * @private
	 * @param {number} kernelRadius
	 * @returns {ShaderMaterial}
	 */
	_createBlurMaterial( kernelRadius ) {

		const coefficients = [];
		const sigma = kernelRadius / 3;

		for ( let i = 0; i < kernelRadius; i ++ ) {

			coefficients.push( 0.39894 * Math.exp( - 0.5 * i * i / ( sigma * sigma ) ) / sigma );

		}

		const centerWeight = coefficients[ 0 ];
		const offsets = [];
		const weights = [];

		for ( let i = 1; i < kernelRadius; i += 2 ) {

			const wa = coefficients[ i ];
			const wb = ( i + 1 ) < kernelRadius ? coefficients[ i + 1 ] : 0;
			const w = wa + wb;

			offsets.push( ( i * wa + ( i + 1 ) * wb ) / w );
			weights.push( w );

		}

		const tapCount = weights.length;

		while ( offsets.length < MAX_KERNEL_TAPS ) {

			offsets.push( 0 );
			weights.push( 0 );

		}

		return new ShaderMaterial( {
			name: 'Bloom.blur',
			uniforms: {
				uTexture: { value: null },
				uResolution: { value: new Vector2( 1, 1 ) },
				uStereo: { value: 0 },
				uDirection: { value: new Vector2( 1, 0 ) },
				uTexelSize: { value: new Vector2( 1, 1 ) },
				uCenterWeight: { value: centerWeight },
				uOffsets: { value: offsets },
				uWeights: { value: weights },
				uCount: { value: tapCount }
			},
			vertexShader: this.material.vertexShader,
			fragmentShader: stereoChunk + blurShader,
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

		this._bloomRT.setSize( width, height );

		let mipWidth = Math.max( 1, Math.floor( width * this.resolutionScale ) );
		let mipHeight = Math.max( 1, Math.floor( height * this.resolutionScale ) );

		this._brightRT.setSize( mipWidth, mipHeight );

		for ( let i = 0; i < this.mips; i ++ ) {

			this._horizontal[ i ].setSize( mipWidth, mipHeight );
			this._vertical[ i ].setSize( mipWidth, mipHeight );

			this._blurMaterials[ i ].uniforms.uTexelSize.value.set( 1 / mipWidth, 1 / mipHeight );

			mipWidth = Math.max( 1, Math.floor( mipWidth / 2 ) );
			mipHeight = Math.max( 1, Math.floor( mipHeight / 2 ) );

		}

	}

	/**
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {import('three').WebGLRenderTarget} writeBuffer
	 * @param {import('three').WebGLRenderTarget} readBuffer
	 */
	render( renderer, writeBuffer, readBuffer ) {

		const stereo = this.resolveStereo( renderer, readBuffer.width ) ? 1 : 0;

		this._highPass.uniforms.uThreshold.value = this.threshold;
		this._highPass.uniforms.uSmoothWidth.value = this.smoothWidth;
		this._highPass.uniforms.uStereo.value = stereo;

		for ( const material of this._blurMaterials ) {

			material.uniforms.uStereo.value = stereo;

		}

		this._bloomMaterial.uniforms.uStereo.value = stereo;
		this.material.uniforms.uStereo.value = stereo;

		// 1. bright pass

		this.renderPass( renderer, this._highPass, this._brightRT, readBuffer.texture, readBuffer.width, readBuffer.height );

		// 2. progressively blurred mips

		let input = this._brightRT;

		for ( let i = 0; i < this.mips; i ++ ) {

			const horizontal = this._horizontal[ i ];
			const vertical = this._vertical[ i ];
			const material = this._blurMaterials[ i ];

			material.uniforms.uDirection.value.set( 1, 0 );
			this.renderPass( renderer, material, horizontal, input.texture, horizontal.width, horizontal.height );

			material.uniforms.uDirection.value.set( 0, 1 );
			this.renderPass( renderer, material, vertical, horizontal.texture, vertical.width, vertical.height );

			input = vertical;

		}

		// 3. composite the mips, then add the result to the scene

		const bloomUniforms = this._bloomMaterial.uniforms;

		bloomUniforms.uStrength.value = this.strength;
		bloomUniforms.uRadius.value = this.radius;

		for ( let i = 0; i < this.mips; i ++ ) {

			bloomUniforms[ 'uBloom' + i ].value = this._vertical[ i ].texture;

		}

		this.renderPass( renderer, this._bloomMaterial, this._bloomRT, readBuffer.texture, readBuffer.width, readBuffer.height );

		this.material.uniforms.uBloom.value = this._bloomRT.texture;
		this.renderPass( renderer, this.material, writeBuffer, readBuffer.texture, readBuffer.width, readBuffer.height );

	}

	dispose() {

		super.dispose();

		this._brightRT.dispose();
		this._bloomRT.dispose();
		this._highPass.dispose();
		this._bloomMaterial.dispose();

		for ( let i = 0; i < this.mips; i ++ ) {

			this._horizontal[ i ].dispose();
			this._vertical[ i ].dispose();
			this._blurMaterials[ i ].dispose();

		}

	}

}
