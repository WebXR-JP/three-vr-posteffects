/**
 * @typedef {import('./PostEffects.js').PostEffectsProps} PostEffectsProps
 * @typedef {import('./PostEffects.js').PostEffectsHandle} PostEffectsHandle
 * @typedef {import('./effects.js').EffectDescriptorProps} EffectDescriptorProps
 */

export { PostEffects } from './PostEffects.js';
export {
	Afterimage,
	ChromaticAberration,
	Bloom,
	LensFlare,
	ColorGrade,
	ToneMapping,
	FXAA,
	Vignette,
	Scanlines,
	FilmGrain
} from './effects.js';
export * from '../index.js';
