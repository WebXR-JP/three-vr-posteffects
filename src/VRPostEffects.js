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

			throw new Error( '@webxr-jp/three-vr-posteffects requires three.js r187 or newer (WebGLRenderer.setEffects).' );

		}

		this.renderer = renderer;
		this.effects = effects;
		this.manageToneMapping = manageToneMapping;

		this._savedToneMapping = null;
		this._bypassState = null;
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

	/**
	 * Temporarily disables every effect while keeping the chain installed.
	 * The per-effect enabled flags are restored by `setBypassed( false )`.
	 *
	 * This is preferable to `setEffects( [] )`, which would also skip the
	 * renderer's final sRGB output pass when tone mapping is NoToneMapping.
	 */
	setBypassed( bypassed ) {

		if ( bypassed === true ) {

			const wasBypassed = this._bypassState !== null;

			if ( wasBypassed === false ) {

				this._bypassState = this.effects.map( ( effect ) => effect.enabled );

			}

			for ( const effect of this.effects ) effect.enabled = false;

			if ( wasBypassed === false ) {

				for ( const effect of this.effects ) {

					if ( effect.reset !== undefined ) effect.reset();

				}

			}

		} else if ( this._bypassState !== null ) {

			this._restoreBypass();

			for ( const effect of this.effects ) {

				if ( effect.reset !== undefined ) effect.reset();

			}

		}

		return this.refresh();

	}

	_restoreBypass() {

		if ( this._bypassState === null ) return;

		for ( let i = 0; i < this.effects.length; i ++ ) {

			if ( i < this._bypassState.length ) this.effects[ i ].enabled = this._bypassState[ i ];

		}

		this._bypassState = null;

	}

	/**
	 * Detaches the chain from the renderer without disposing the effects.
	 * Useful for React StrictMode / hot reload, where the same chain is
	 * installed again after a cleanup.
	 */
	detach() {

		if ( this._disposed === true ) return this;

		this._restoreBypass();

		if ( this._savedToneMapping !== null ) {

			this.renderer.toneMapping = this._savedToneMapping;
			this._savedToneMapping = null;

		}

		this.renderer.setEffects( null );

		return this;

	}

	setPreset( name ) {

		applyPreset( this.effects, name );
		return this.refresh();

	}

	dispose() {

		if ( this._disposed === true ) return;

		this.detach();
		this._disposed = true;

		for ( const effect of this.effects ) {

			if ( effect.dispose !== undefined ) effect.dispose();

		}

	}

}
