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

	get isBypassed() {

		return this._bypassState !== null;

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

		// Keep an active bypass applied to the new chain: record each new
		// effect's current flag, then turn it off like the rest. Effects
		// leaving the chain get their snapshot back and are dropped from
		// the map, so they are not left disabled forever.
		if ( this._bypassState !== null ) {

			const retained = new Set( this.effects );

			for ( const [ effect, enabled ] of [ ...this._bypassState ] ) {

				if ( ! retained.has( effect ) ) {

					effect.enabled = enabled;
					this._bypassState.delete( effect );

				}

			}

			for ( const effect of this.effects ) {

				if ( ! this._bypassState.has( effect ) ) this._bypassState.set( effect, effect.enabled );

				effect.enabled = false;

			}

		}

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

			// Keyed by instance (not index) so reordering the chain while
			// bypassed cannot restore one effect's flag onto another.
			if ( wasBypassed === false ) this._bypassState = new Map();

			for ( const effect of this.effects ) {

				if ( ! this._bypassState.has( effect ) ) this._bypassState.set( effect, effect.enabled );

				effect.enabled = false;

			}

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

		for ( const effect of this.effects ) {

			if ( this._bypassState.has( effect ) ) effect.enabled = this._bypassState.get( effect );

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
