/**
 * GLSL helpers shared by every full-screen effect.
 *
 * `uStereo` is 1 when the effect is running on a side-by-side stereo buffer
 * (WebXR on WebGL, or an explicit preview). Screen-space effects must then
 * compute their radial coordinates per eye instead of per texture, otherwise
 * vignette / chromatic aberration would be centred on the seam between the eyes.
 */
export const stereoChunk = /* glsl */ `
uniform vec2 uResolution;
uniform float uStereo;

vec2 effectEyeLocalUv( vec2 uv ) {

	return mix( uv, vec2( fract( uv.x * 2.0 ), uv.y ), uStereo );

}

float effectEyeIndex( vec2 uv ) {

	return mix( 0.0, step( 0.5, uv.x ), uStereo );

}

vec2 effectFullUv( float eye, vec2 localUv ) {

	vec2 clampedLocal = vec2( clamp( localUv.x, 0.0, 1.0 ), localUv.y );
	return mix( localUv, vec2( ( eye + clampedLocal.x ) * 0.5, clampedLocal.y ), uStereo );

}

vec2 effectClampToEye( vec2 fullUv, vec2 referenceUv ) {

	if ( uStereo > 0.5 ) {

		float eye = step( 0.5, referenceUv.x );
		float texel = 1.0 / uResolution.x;
		fullUv.x = clamp( fullUv.x, eye * 0.5 + texel, ( eye + 1.0 ) * 0.5 - texel );

	}

	return fullUv;

}

vec2 effectWrapEye( vec2 fullUv, vec2 referenceUv ) {

	if ( uStereo > 0.5 ) {

		float eye = step( 0.5, referenceUv.x );
		float localX = fract( ( fullUv.x - eye * 0.5 ) * 2.0 );
		return vec2( ( eye + localX ) * 0.5, clamp( fullUv.y, 0.0, 1.0 ) );

	}

	return fract( fullUv );

}
`;

export const fullscreenVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {

	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );

}
`;

export const copyFragmentShader = /* glsl */ `
uniform sampler2D uTexture;
varying vec2 vUv;

void main() {

	gl_FragColor = texture2D( uTexture, vUv );

}
`;
