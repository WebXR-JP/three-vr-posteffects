import { NoToneMapping } from 'three';

import { applyPreset } from './presets.js';

/**
 * Small convenience wrapper around `renderer.setEffects()`.
 *
 * It does two things on top of the raw renderer API:
 * - keeps `renderer.toneMapping` in sync when a `ToneMappingEffect` is present
 *   (the renderer must not tone map a second time after the chain);
 * - offers preset / enable helpers and disposes the effects on `dispose()`.
 */
export class VRPostEffects {

	/**
	 * @param {import('three').WebGLRenderer} renderer
	 * @param {Array} [effects] - Effects from `createEffects()` or your own array.
	 * @param {Object} [options]
	 * @param {boolean} [options.manageToneMapping=true]
	 */
	constructor( renderer, effects = [], { manageToneMapping = true } = {} ) {

		if ( typeof renderer.setEffects !== 'function' ) {

			throw new Error( 'three-vr-posteffects requires three.js r187 or newer (WebGLRenderer.setEffects).' );

		}

		this.renderer = renderer;
		this.effects = effects;
		this.manageToneMapping = manageToneMapping;

		this._savedToneMapping = null;
		this._disposed = false;

		this.install();

	}

	get hasToneMappingEffect() {

		return this.effects.some( ( effect ) => effect.isToneMappingEffect === true && effect.enabled !== false );

	}

	install() {

		if ( this.manageToneMapping === true ) {

			if ( this.hasToneMappingEffect === true ) {

				if ( this._savedToneMapping === null ) {

					this._savedToneMapping = this.renderer.toneMapping;

				}

				this.renderer.toneMapping = NoToneMapping;

			} else if ( this._savedToneMapping !== null ) {

				this.renderer.toneMapping = this._savedToneMapping;
				this._savedToneMapping = null;

			}

		}

		this.renderer.setEffects( this.effects );

		return this;

	}

	/**
	 * Call after changing `effect.enabled` so the renderer tone mapping state
	 * follows the presence of the ToneMappingEffect.
	 */
	refresh() {

		return this.install();

	}

	setEffects( effects ) {

		this.effects = effects;
		return this.install();

	}

	setEnabled( key, enabled ) {

		for ( const effect of this.effects ) {

			if ( effect.key === key ) effect.enabled = enabled;

		}

		return this.refresh();

	}

	setPreset( name ) {

		applyPreset( this.effects, name );
		return this.refresh();

	}

	dispose() {

		if ( this._disposed === true ) return;

		this._disposed = true;

		if ( this._savedToneMapping !== null ) {

			this.renderer.toneMapping = this._savedToneMapping;
			this._savedToneMapping = null;

		}

		this.renderer.setEffects( null );

		for ( const effect of this.effects ) {

			if ( effect.dispose !== undefined ) effect.dispose();

		}

	}

}
