import { PostEffect } from '../core/PostEffect.js';

const fragmentShader = /* glsl */ `
uniform sampler2D uTexture;
uniform float uIntensity;
uniform float uCount;
uniform float uSpeed;
uniform float uTime;
varying vec2 vUv;

void main() {

	vec4 base = texture2D( uTexture, vUv );
	vec2 uv = effectEyeLocalUv( vUv );

	float animatedY = uv.y - uTime * uSpeed;
	float scanline = sin( animatedY * uCount );
	float amount = ( scanline * 0.5 + 0.5 ) * uIntensity;

	gl_FragColor = vec4( base.rgb * ( 1.0 - amount ), base.a );

}
`;

/**
 * @typedef {Object} ScanlinesOptions
 * @property {number} [intensity]
 * @property {number} [count]
 * @property {number} [speed]
 */

/**
 * Animated CRT scanlines, ported from three's TSL `scanlines()`. Line count and
 * scrolling are per eye on a stereo buffer.
 */
export class ScanlinesEffect extends PostEffect {

	/**
	 * @param {ScanlinesOptions} [options]
	 */
	constructor( { intensity = 0.25, count = 420, speed = 1.0 } = {} ) {

		super( {
			name: 'Scanlines',
			key: 'scanlines',
			fragmentShader,
			uniforms: {
				uIntensity: { value: intensity },
				uCount: { value: count },
				uSpeed: { value: speed },
				uTime: { value: 0 }
			}
		} );

		this.intensity = intensity;
		this.count = count;
		this.speed = speed;
		this.time = 0;
		this.autoTime = true;

	}

	/** @type {(renderer: import('three').WebGLRenderer, readBuffer: import('three').WebGLRenderTarget) => void} */
	update() {

		if ( this.autoTime === true ) this.time = performance.now() * 0.001;

		this.uniforms.uIntensity.value = this.intensity;
		this.uniforms.uCount.value = this.count;
		this.uniforms.uSpeed.value = this.speed;
		this.uniforms.uTime.value = this.time;

	}

}
