import { AfterimageEffect } from './effects/AfterimageEffect.js';
import { BloomEffect } from './effects/BloomEffect.js';
import { ChromaticAberrationEffect } from './effects/ChromaticAberrationEffect.js';
import { ColorGradeEffect } from './effects/ColorGradeEffect.js';
import { FilmGrainEffect } from './effects/FilmGrainEffect.js';
import { FXAAEffect } from './effects/FXAAEffect.js';
import { LensFlareEffect } from './effects/LensFlareEffect.js';
import { ScanlinesEffect } from './effects/ScanlinesEffect.js';
import { ToneMappingEffect } from './effects/ToneMappingEffect.js';
import { VignetteEffect } from './effects/VignetteEffect.js';

/**
 * @typedef {typeof DEFAULTS} EffectDefaults
 * @typedef {{ [K in keyof EffectDefaults]?: Partial<EffectDefaults[K]> }} EffectOverrides
 * @typedef {keyof typeof PRESETS} PresetName
 */

/**
 * Order matters: it reproduces the reference demo's graph.
 *
 *   afterimage -> chromatic aberration -> bloom -> lens flare
 *   -> color grade -> tone mapping -> FXAA -> vignette -> scanlines -> grain
 */
/** @type {Array<keyof EffectDefaults>} */
export const EFFECT_ORDER = [
	'afterimage',
	'chromaticAberration',
	'bloom',
	'lensFlare',
	'colorGrade',
	'toneMapping',
	'fxaa',
	'vignette',
	'scanlines',
	'filmGrain'
];

export const DEFAULTS = {
	afterimage: { enabled: false, damp: 0.85 },
	chromaticAberration: { enabled: true, strength: 0.3, scale: 1.1 },
	bloom: { enabled: true, strength: 0.9, radius: 0.5, threshold: 0.7, smoothWidth: 0.01, resolutionScale: 1.0 },
	lensFlare: { enabled: false, intensity: 1.0, threshold: 0.6, spacing: 0.25, attenuation: 25, ghosts: 4, tint: /** @type {import('three').ColorRepresentation} */ ( 0xffbfff ) },
	colorGrade: { enabled: true, exposure: 1.0, contrast: 1.05, saturation: 1.15, hue: 0.0 },
	toneMapping: { enabled: true, mode: /** @type {import('./effects/ToneMappingEffect.js').ToneMappingMode} */ ( 'ACES' ), exposure: 1.0 },
	fxaa: { enabled: false },
	vignette: { enabled: true, intensity: 0.45, smoothness: 0.6 },
	scanlines: { enabled: false, intensity: 0.25, count: 420, speed: 1.0 },
	filmGrain: { enabled: true, intensity: 0.12 }
};

/**
 * Presets from the reference demo. Each preset starts from DEFAULTS and only
 * lists the values it changes.
 *
 * @type {{ 'Neon Dream': EffectOverrides, Clean: EffectOverrides, 'Retro CRT': EffectOverrides, 'Dream Trail': EffectOverrides, Overdrive: EffectOverrides }}
 */
export const PRESETS = {
	'Neon Dream': {},
	Clean: {
		bloom: { strength: 0.5, threshold: 1.0 },
		chromaticAberration: { enabled: false },
		vignette: { enabled: false },
		filmGrain: { enabled: false },
		colorGrade: { contrast: 1.0, saturation: 1.0 },
		fxaa: { enabled: true }
	},
	'Retro CRT': {
		scanlines: { enabled: true, intensity: 0.45 },
		chromaticAberration: { strength: 1.2 },
		filmGrain: { intensity: 0.4 },
		vignette: { intensity: 0.75 },
		colorGrade: { saturation: 1.35, contrast: 1.25 },
		bloom: { strength: 1.4 }
	},
	'Dream Trail': {
		afterimage: { enabled: true, damp: 0.9 },
		lensFlare: { enabled: true },
		bloom: { strength: 1.8, radius: 0.8, threshold: 0.4 },
		colorGrade: { hue: - 0.25 },
		chromaticAberration: { strength: 0.6 }
	},
	Overdrive: {
		lensFlare: { enabled: true, intensity: 1.6, threshold: 0.5 },
		bloom: { strength: 1.8 },
		colorGrade: { exposure: 1.25, saturation: 1.5 },
		toneMapping: { mode: 'AgX' }
	}
};

function mergeConfig( base, overrides ) {

	const result = {};

	for ( const key of Object.keys( base ) ) {

		result[ key ] = { ...base[ key ], ...( overrides[ key ] ?? {} ) };

	}

	return result;

}

function createEffect( key, config ) {

	switch ( key ) {

		case 'afterimage': return new AfterimageEffect( config );
		case 'chromaticAberration': return new ChromaticAberrationEffect( config );
		case 'bloom': return new BloomEffect( config );
		case 'lensFlare': return new LensFlareEffect( config );
		case 'colorGrade': return new ColorGradeEffect( config );
		case 'toneMapping': return new ToneMappingEffect( config );
		case 'fxaa': return new FXAAEffect();
		case 'vignette': return new VignetteEffect( config );
		case 'scanlines': return new ScanlinesEffect( config );
		case 'filmGrain': return new FilmGrainEffect( config );
		default: throw new Error( `Unknown effect key: ${ key }` );

	}

}

/**
 * Creates a complete, ordered effect chain.
 *
 * @param {EffectOverrides} [overrides] - Partial config keyed by effect (`bloom`, …).
 * @returns {Array<import('./core/PostEffect.js').AnyEffect>} Effects ready for `renderer.setEffects()`.
 */
export function createEffects( overrides = {} ) {

	const config = mergeConfig( DEFAULTS, overrides );

	const effects = EFFECT_ORDER.map( ( key ) => {

		const effect = createEffect( key, config[ key ] );
		effect.enabled = config[ key ].enabled !== false;
		return effect;

	} );

	// The flare is built from the bloom-only texture when bloom is available,
	// which is how the reference demo wires lensflare( bloomNode ).
	const bloom = effects.find( ( effect ) => effect.key === 'bloom' );
	const lensFlare = effects.find( ( effect ) => effect.key === 'lensFlare' );

	if ( bloom !== undefined && lensFlare !== undefined ) lensFlare.source = bloom;

	return effects;

}

function applyConfig( effect, config ) {

	for ( const [ key, value ] of Object.entries( config ) ) {

		if ( key === 'enabled' ) {

			effect.enabled = value;

		} else if ( key === 'tint' ) {

			effect.tint.set( value );

		} else if ( key === 'mode' ) {

			effect.mode = value;

		} else if ( key in effect ) {

			effect[ key ] = value;

		}

	}

}

/**
 * Applies partial per-effect values without resetting the rest of the chain.
 * Used by the React component for its `config` prop.
 *
 * @param {Array<import('./core/PostEffect.js').AnyEffect>} effects
 * @param {EffectOverrides} overrides - Partial config keyed by effect (`bloom`, …).
 */
export function applyOverrides( effects, overrides ) {

	for ( const effect of effects ) {

		const config = overrides[ effect.key ];

		if ( config !== undefined ) applyConfig( effect, config );

	}

}

/**
 * Resets an existing chain to a named preset. Unlike `createEffects()`, this
 * keeps the same objects so the renderer does not need to rebuild its shaders.
 *
 * @param {Array<import('./core/PostEffect.js').AnyEffect>} effects - Chain returned by `createEffects()`.
 * @param {PresetName} name - One of `Object.keys( PRESETS )`.
 */
export function applyPreset( effects, name ) {

	const preset = PRESETS[ name ];

	if ( preset === undefined ) {

		throw new Error( `Unknown preset: ${ name }. Available: ${ Object.keys( PRESETS ).join( ', ' ) }` );

	}

	const config = mergeConfig( DEFAULTS, preset );

	for ( const effect of effects ) {

		if ( config[ effect.key ] !== undefined ) applyConfig( effect, config[ effect.key ] );

	}

}
