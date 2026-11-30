import { PostEffect } from '../core/PostEffect.js';

const fragmentShader = /* glsl */ `
uniform sampler2D uTexture;
uniform float uIntensity;
uniform float uSmoothness;
varying vec2 vUv;

void main() {

	vec4 base = texture2D( uTexture, vUv );
	vec2 uv = effectEyeLocalUv( vUv );

	// Matches the demo's circle(1.42, smoothness) mask.
	float dist = length( uv - 0.5 ) * 2.0;
	float outer = 1.42;
	float edge = max( uSmoothness * outer, 0.0001 );
	float mask = 1.0 - smoothstep( outer - edge, outer, dist );

	float amount = mix( 1.0 - uIntensity, 1.0, mask );

	gl_FragColor = vec4( base.rgb * amount, base.a );

}
`;

/**
 * Per-eye radial vignette. The mask is centred on each eye when the effect
 * runs on an XR side-by-side buffer.
 */
export class VignetteEffect extends PostEffect {

	constructor( { intensity = 0.45, smoothness = 0.6 } = {} ) {

		super( {
			name: 'Vignette',
			key: 'vignette',
			fragmentShader,
			uniforms: {
				uIntensity: { value: intensity },
				uSmoothness: { value: smoothness }
			}
		} );

		this.intensity = intensity;
		this.smoothness = smoothness;

	}

	update() {

		this.uniforms.uIntensity.value = this.intensity;
		this.uniforms.uSmoothness.value = this.smoothness;

	}

}
