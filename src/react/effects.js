import { Fragment, isValidElement } from 'react';

import { AfterimageEffect } from '../effects/AfterimageEffect.js';
import { BloomEffect } from '../effects/BloomEffect.js';
import { ChromaticAberrationEffect } from '../effects/ChromaticAberrationEffect.js';
import { ColorGradeEffect } from '../effects/ColorGradeEffect.js';
import { FilmGrainEffect } from '../effects/FilmGrainEffect.js';
import { FXAAEffect } from '../effects/FXAAEffect.js';
import { LensFlareEffect } from '../effects/LensFlareEffect.js';
import { ScanlinesEffect } from '../effects/ScanlinesEffect.js';
import { ToneMappingEffect } from '../effects/ToneMappingEffect.js';
import { VignetteEffect } from '../effects/VignetteEffect.js';

/**
 * Props every descriptor component accepts on top of its effect options:
 * `enabled` toggles that one effect, `stereo` overrides stereo detection.
 *
 * @typedef {Object} EffectDescriptorProps
 * @property {boolean} [enabled]
 * @property {boolean | 'auto'} [stereo]
 */

/**
 * Descriptor component type: a function component (never rendered) carrying
 * the static `effectClass` / `effectKey` markers `<PostEffects>` reads.
 *
 * @template Props
 * @template {string} Key
 * @template Ctor
 * @typedef {import('react').FunctionComponent<Props> & { effectClass: Ctor, effectKey: Key, displayName: string }} EffectDescriptor
 */

const COMPONENT_NAMES = [
	'Afterimage',
	'ChromaticAberration',
	'Bloom',
	'LensFlare',
	'ColorGrade',
	'ToneMapping',
	'FXAA',
	'Vignette',
	'Scanlines',
	'FilmGrain'
];

// Warn-once set for unkeyed duplicate effect types (module scope so
// re-renders do not repeat the same warning).
const warnedUnkeyed = new Set();

/**
 * Creates a descriptor component for one effect class.
 *
 * The component is never rendered: `<PostEffects>` reads the static
 * `effectClass` / `effectKey` markers from its children elements, so the
 * component itself is a plain function returning `null`. No hooks can be
 * used inside it.
 *
 * @template Ctor
 * @param {string} effectKey - Preset key of the effect (e.g. `'bloom'`).
 * @param {Ctor} Ctor - Effect class (e.g. `BloomEffect`).
 * @returns {EffectDescriptor<Record<string, unknown>, string, Ctor>} Descriptor component with `effectClass` / `effectKey`.
 */
export function createEffectDescriptor( effectKey, Ctor ) {

	const Component = () => null;

	Component.effectClass = Ctor;
	Component.effectKey = effectKey;
	Component.displayName = Ctor.name.replace( /Effect$/, '' );

	return Component;

}

export const Afterimage = /** @type {EffectDescriptor<import('../effects/AfterimageEffect.js').AfterimageOptions & EffectDescriptorProps, 'afterimage', typeof AfterimageEffect>} */ (
	createEffectDescriptor( 'afterimage', AfterimageEffect )
);
export const ChromaticAberration = /** @type {EffectDescriptor<Omit<import('../effects/ChromaticAberrationEffect.js').ChromaticAberrationOptions, 'center'> & EffectDescriptorProps & { center?: import('three').Vector2 | [number, number] | { x: number, y: number } }, 'chromaticAberration', typeof ChromaticAberrationEffect>} */ (
	createEffectDescriptor( 'chromaticAberration', ChromaticAberrationEffect )
);
export const Bloom = /** @type {EffectDescriptor<import('../effects/BloomEffect.js').BloomOptions & EffectDescriptorProps, 'bloom', typeof BloomEffect>} */ (
	createEffectDescriptor( 'bloom', BloomEffect )
);
export const LensFlare = /** @type {EffectDescriptor<Omit<import('../effects/LensFlareEffect.js').LensFlareOptions, 'source'> & EffectDescriptorProps & { source?: import('../effects/BloomEffect.js').BloomEffect | string | null }, 'lensFlare', typeof LensFlareEffect>} */ (
	createEffectDescriptor( 'lensFlare', LensFlareEffect )
);
export const ColorGrade = /** @type {EffectDescriptor<import('../effects/ColorGradeEffect.js').ColorGradeOptions & EffectDescriptorProps, 'colorGrade', typeof ColorGradeEffect>} */ (
	createEffectDescriptor( 'colorGrade', ColorGradeEffect )
);
export const ToneMapping = /** @type {EffectDescriptor<import('../effects/ToneMappingEffect.js').ToneMappingOptions & EffectDescriptorProps, 'toneMapping', typeof ToneMappingEffect>} */ (
	createEffectDescriptor( 'toneMapping', ToneMappingEffect )
);
export const FXAA = /** @type {EffectDescriptor<import('../effects/FXAAEffect.js').FXAAOptions & { enabled?: boolean }, 'fxaa', typeof FXAAEffect>} */ (
	createEffectDescriptor( 'fxaa', FXAAEffect )
);
export const Vignette = /** @type {EffectDescriptor<import('../effects/VignetteEffect.js').VignetteOptions & EffectDescriptorProps, 'vignette', typeof VignetteEffect>} */ (
	createEffectDescriptor( 'vignette', VignetteEffect )
);
export const Scanlines = /** @type {EffectDescriptor<import('../effects/ScanlinesEffect.js').ScanlinesOptions & EffectDescriptorProps & { autoTime?: boolean }, 'scanlines', typeof ScanlinesEffect>} */ (
	createEffectDescriptor( 'scanlines', ScanlinesEffect )
);
export const FilmGrain = /** @type {EffectDescriptor<import('../effects/FilmGrainEffect.js').FilmGrainOptions & EffectDescriptorProps & { autoTime?: boolean }, 'filmGrain', typeof FilmGrainEffect>} */ (
	createEffectDescriptor( 'filmGrain', FilmGrainEffect )
);

function describeValue( value ) {

	if ( typeof value === 'string' ) return `a string ("${ value }")`;
	if ( typeof value === 'number' ) return `a number (${ value })`;

	return typeof value;

}

function invalidChildError( received ) {

	return new Error(
		`<PostEffects> children must be effect descriptor components (${ COMPONENT_NAMES.join( ', ' ) }); received ${ received }.`
	);

}

/**
 * One flattened `<PostEffects>` child.
 *
 * @typedef {Object} EffectEntry
 * @property {string} identity
 * @property {string} effectKey
 * @property {typeof import('../core/PostEffect.js').PostEffect | typeof import('../effects/FXAAEffect.js').FXAAEffect} Ctor
 * @property {Record<string, unknown>} props
 */

/**
 * Flattens `<PostEffects>` children into effect entries, in document order.
 *
 * Arrays are expanded recursively and fragments (`<>…</>`) are unwrapped via
 * `props.children`. `Children.toArray` is deliberately not used: it keeps
 * fragments intact and rewrites keys, which would break instance identity
 * across reorders. `null` / `undefined` / booleans are skipped.
 *
 * @param {import('react').ReactNode} children - The `children` prop of `<PostEffects>`.
 * @returns {Array<EffectEntry>}
 *   Entries in render order. `identity` is `element.key` when present,
 *   otherwise `` `${effectKey}#${occurrence}` `` for that effect type.
 *   `props` excludes `children` and any key whose value is `undefined`.
 * @throws {Error} On strings, numbers or unknown element types.
 */
export function collectEffectEntries( children ) {

	const entries = [];
	const counts = new Map();

	const visit = ( node ) => {

		if ( node === null || node === undefined || node === false || node === true ) return;

		if ( Array.isArray( node ) ) {

			for ( const child of node ) visit( child );

			return;

		}

		if ( ! isValidElement( node ) ) throw invalidChildError( describeValue( node ) );

		const type = node.type;

		if ( type === Fragment || type === Symbol.for( 'react.fragment' ) ) {

			visit( node.props?.children );

			return;

		}

		const Ctor = type?.effectClass;
		const effectKey = type?.effectKey;

		if ( typeof type !== 'function' || Ctor === undefined || effectKey === undefined ) throw invalidChildError( 'an unknown element' );

		const occurrence = counts.get( effectKey ) ?? 0;
		counts.set( effectKey, occurrence + 1 );

		const key = node.key;

		if ( occurrence >= 1 && ( key === null || key === undefined ) && ! warnedUnkeyed.has( effectKey ) ) {

			warnedUnkeyed.add( effectKey );

			console.warn(
				`<PostEffects>: multiple <${ ComponentName( effectKey ) }> children without a \`key\` prop; ` +
				'instances are matched by position, so reordering or inserting effects can swap their state. ' +
				'Add a stable `key` to each duplicated effect.'
			);

		}

		// Drop `children` and undefined-valued keys: `strength={undefined}`
		// is how JSX spells "not specified", and must follow the same
		// default/reset path as omitting the prop entirely.
		const props = {};

		for ( const [ key, value ] of Object.entries( node.props ) ) {

			if ( key === 'children' || value === undefined ) continue;

			props[ key ] = value;

		}

		entries.push( {
			identity: String( key ?? `${ effectKey }#${ occurrence }` ),
			effectKey,
			Ctor,
			props
		} );

	};

	visit( children );

	return entries;

}

function ComponentName( effectKey ) {

	const names = {
		afterimage: 'Afterimage',
		chromaticAberration: 'ChromaticAberration',
		bloom: 'Bloom',
		lensFlare: 'LensFlare',
		colorGrade: 'ColorGrade',
		toneMapping: 'ToneMapping',
		fxaa: 'FXAA',
		vignette: 'Vignette',
		scanlines: 'Scanlines',
		filmGrain: 'FilmGrain'
	};

	return names[ effectKey ] ?? effectKey;

}
