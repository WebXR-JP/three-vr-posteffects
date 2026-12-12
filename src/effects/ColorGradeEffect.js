import { PostEffect } from '../core/PostEffect.js';

const fragmentShader = /* glsl */ `
uniform sampler2D uTexture;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uHue;
varying vec2 vUv;

const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );

vec3 rotateHue( vec3 color, float angle ) {

	// Rodrigues rotation around the grey axis, matching three's TSL hue().
	const vec3 k = vec3( 0.57735, 0.57735, 0.57735 );
	float c = cos( angle );
	float s = sin( angle );

	return max(
		color * c + cross( k, color ) * s + k * dot( k, color ) * ( 1.0 - c ),
		0.0
	);

}

void main() {

	vec4 base = texture2D( uTexture, vUv );
	vec3 color = base.rgb;

	// Scene-referred grading, exactly like the demo's pipeline:
	// exposure -> contrast around 0.18 -> saturation -> hue.
	color *= uExposure;
	color = pow( max( color / 0.18, 0.0 ), vec3( uContrast ) ) * 0.18;

	float luminance = dot( color, LUMA );
	color = max( mix( vec3( luminance ), color, uSaturation ), 0.0 );
	color = rotateHue( color, uHue );

	gl_FragColor = vec4( color, base.a );

}
`;

/**
 * @typedef {Object} ColorGradeOptions
 * @property {number} [exposure]
 * @property {number} [contrast]
 * @property {number} [saturation]
 * @property {number} [hue]
 */

/**
 * Exposure / contrast / saturation / hue grading. Designed to run on the HDR
 * (scene-referred) buffer before tone mapping, like the reference demo.
 */
export class ColorGradeEffect extends PostEffect {

	/**
	 * @param {ColorGradeOptions} [options]
	 */
	constructor( { exposure = 1.0, contrast = 1.05, saturation = 1.15, hue = 0.0 } = {} ) {

		super( {
			name: 'Color Grade',
			key: 'colorGrade',
			fragmentShader,
			uniforms: {
				uExposure: { value: exposure },
				uContrast: { value: contrast },
				uSaturation: { value: saturation },
				uHue: { value: hue }
			}
		} );

		this.exposure = exposure;
		this.contrast = contrast;
		this.saturation = saturation;
		this.hue = hue;

	}

	/** @type {(renderer: import('three').WebGLRenderer, readBuffer: import('three').WebGLRenderTarget) => void} */
	update() {

		this.uniforms.uExposure.value = this.exposure;
		this.uniforms.uContrast.value = this.contrast;
		this.uniforms.uSaturation.value = this.saturation;
		this.uniforms.uHue.value = this.hue;

	}

}
