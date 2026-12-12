import { Vector2 } from 'three';

import { PostEffect } from '../core/PostEffect.js';

const fragmentShader = /* glsl */ `
uniform sampler2D uTexture;
uniform float uStrength;
uniform float uScale;
uniform vec2 uCenter;
varying vec2 vUv;

void main() {

	vec2 local = effectEyeLocalUv( vUv );
	float eye = effectEyeIndex( vUv );

	vec2 offset = local - uCenter;
	float distanceFromCenter = length( offset );

	// Same stepped radial scaling as three's ChromaticAberrationNode.
	float redScale = 1.0 + uScale * 0.02 * uStrength;
	float blueScale = 1.0 - uScale * 0.02 * uStrength;

	float aberration = uStrength * distanceFromCenter;

	vec2 redUv = uCenter + offset * redScale + offset * aberration * 0.01;
	vec2 greenUv = uCenter + offset;
	vec2 blueUv = uCenter + offset * blueScale - offset * aberration * 0.01;

	vec4 base = texture2D( uTexture, vUv );

	float r = texture2D( uTexture, effectFullUv( eye, redUv ) ).r;
	float g = texture2D( uTexture, effectFullUv( eye, greenUv ) ).g;
	float b = texture2D( uTexture, effectFullUv( eye, blueUv ) ).b;

	gl_FragColor = vec4( r, g, b, base.a );

}
`;

/**
 * @typedef {Object} ChromaticAberrationOptions
 * @property {number} [strength]
 * @property {number} [scale]
 * @property {Vector2} [center]
 */

/**
 * Radial RGB split, ported from three's TSL ChromaticAberrationNode.
 */
export class ChromaticAberrationEffect extends PostEffect {

	/**
	 * @param {ChromaticAberrationOptions} [options]
	 */
	constructor( { strength = 0.3, scale = 1.1, center = new Vector2( 0.5, 0.5 ) } = {} ) {

		super( {
			name: 'Chromatic Aberration',
			key: 'chromaticAberration',
			fragmentShader,
			uniforms: {
				uStrength: { value: strength },
				uScale: { value: scale },
				uCenter: { value: center.clone() }
			}
		} );

		this.strength = strength;
		this.scale = scale;
		this.center = center.clone();

	}

	/** @type {(renderer: import('three').WebGLRenderer, readBuffer: import('three').WebGLRenderTarget) => void} */
	update() {

		this.uniforms.uStrength.value = this.strength;
		this.uniforms.uScale.value = this.scale;
		this.uniforms.uCenter.value.copy( this.center );

	}

}
