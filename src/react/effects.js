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
 * @param {string} effectKey - Preset key of the effect (e.g. `'bloom'`).
 * @param {Function} Ctor - Effect class (e.g. `BloomEffect`).
 * @returns {Function} Descriptor component with `effectClass` / `effectKey`.
 */
export function createEffectDescriptor( effectKey, Ctor ) {

	const Component = () => null;

	Component.effectClass = Ctor;
	Component.effectKey = effectKey;
	Component.displayName = Ctor.name.replace( /Effect$/, '' );

	return Component;

}

export const Afterimage = createEffectDescriptor( 'afterimage', AfterimageEffect );
export const ChromaticAberration = createEffectDescriptor( 'chromaticAberration', ChromaticAberrationEffect );
export const Bloom = createEffectDescriptor( 'bloom', BloomEffect );
export const LensFlare = createEffectDescriptor( 'lensFlare', LensFlareEffect );
export const ColorGrade = createEffectDescriptor( 'colorGrade', ColorGradeEffect );
export const ToneMapping = createEffectDescriptor( 'toneMapping', ToneMappingEffect );
export const FXAA = createEffectDescriptor( 'fxaa', FXAAEffect );
export const Vignette = createEffectDescriptor( 'vignette', VignetteEffect );
export const Scanlines = createEffectDescriptor( 'scanlines', ScanlinesEffect );
export const FilmGrain = createEffectDescriptor( 'filmGrain', FilmGrainEffect );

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
 * Flattens `<PostEffects>` children into effect entries, in document order.
 *
 * Arrays are expanded recursively and fragments (`<>…</>`) are unwrapped via
 * `props.children`. `Children.toArray` is deliberately not used: it keeps
 * fragments intact and rewrites keys, which would break instance identity
 * across reorders. `null` / `undefined` / booleans are skipped.
 *
 * @param {*} children - The `children` prop of `<PostEffects>`.
 * @returns {Array<{ identity: string, effectKey: string, Ctor: Function, props: Object }>}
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
