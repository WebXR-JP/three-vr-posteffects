import { PostEffect } from '../core/PostEffect.js';

const fragmentShader = /* glsl */ `
uniform sampler2D uTexture;
uniform float uIntensity;
uniform float uTime;
varying vec2 vUv;

float hash12( vec2 p ) {

	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );

}

void main() {

	vec4 base = texture2D( uTexture, vUv );
	vec2 uv = effectEyeLocalUv( vUv );

	float noise = hash12( fract( uv + uTime ) );
	vec3 grained = base.rgb + base.rgb * clamp( noise + 0.1, 0.0, 1.0 );

	gl_FragColor = vec4( mix( base.rgb, grained, uIntensity ), base.a );

}
`;

/**
 * @typedef {Object} FilmGrainOptions
 * @property {number} [intensity]
 */

/**
 * Animated film grain. Slightly different hash than three's TSL `rand()` but
 * the same additive-on-base formulation.
 */
export class FilmGrainEffect extends PostEffect {

	/**
	 * @param {FilmGrainOptions} [options]
	 */
	constructor( { intensity = 0.12 } = {} ) {

		super( {
			name: 'Film Grain',
			key: 'filmGrain',
			fragmentShader,
			uniforms: {
				uIntensity: { value: intensity },
				uTime: { value: 0 }
			}
		} );

		this.intensity = intensity;
		this.time = 0;
		this.autoTime = true;

	}

	/** @type {(renderer: import('three').WebGLRenderer, readBuffer: import('three').WebGLRenderTarget) => void} */
	update() {

		if ( this.autoTime === true ) this.time = performance.now() * 0.001;

		this.uniforms.uIntensity.value = this.intensity;
		this.uniforms.uTime.value = this.time;

	}

}
