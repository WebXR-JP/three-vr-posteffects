// 消費側の型テスト: パッケージ名経由（生成された types/）で解決し、
// examples/react の実際の使い方と同等のコードが型として通ること、
// 不正な使い方（preset 名・config キー・descriptor の props）が
// 型エラーになることを確認する。実行はせず型チェックのみ行う。

import { createRef } from 'react';
import type { WebGLRenderer } from 'three';

import {
	applyOverrides,
	applyPreset,
	BloomEffect,
	createEffects,
	DEFAULTS,
	FXAAEffect,
	PRESETS,
	ToneMappingEffect,
	VRPostEffects
} from '@webxr-jp/three-vr-posteffects';
import type {
	AnyEffect,
	BloomOptions,
	EffectOverrides,
	PresetName
} from '@webxr-jp/three-vr-posteffects';
import {
	Bloom,
	ChromaticAberration,
	FilmGrain,
	FXAA,
	LensFlare,
	PostEffects,
	ToneMapping
} from '@webxr-jp/three-vr-posteffects/react';
import type {
	PostEffectsHandle,
	PostEffectsProps
} from '@webxr-jp/three-vr-posteffects/react';

declare const renderer: WebGLRenderer;

// --- vanilla: createEffects / applyPreset / VRPostEffects ---

const effects = createEffects( { bloom: { strength: 2 } } );
applyPreset( effects, 'Retro CRT' );
applyOverrides( effects, { toneMapping: { mode: 'AgX' } } );

const post = new VRPostEffects( renderer );
const postWithChain = new VRPostEffects( renderer, effects, { manageToneMapping: false } );
post.refresh();
post.setPreset( 'Clean' );
post.setBypassed( true );
const bypassed: boolean = post.isBypassed;
const hasToneMapping: boolean = post.hasToneMappingEffect;

// --- FXAAEffect を含むチェーン（AnyEffect） ---
// FXAAEffect は PostEffect を継承しないが、正当なチェーン要素である。

const mixedChain: AnyEffect[] = [ new FXAAEffect(), new BloomEffect() ];
const fxaaAsAny: AnyEffect = new FXAAEffect();
const bloomAsAny: AnyEffect = new BloomEffect();
const chainFromCreate: AnyEffect[] = createEffects();
const postMixed = new VRPostEffects( renderer, [ new FXAAEffect(), new BloomEffect() ] );
applyPreset( [ new FXAAEffect() ], 'Clean' );
applyOverrides( [ new FXAAEffect() ], { fxaa: { enabled: true } } );
const withFxaaChain = <PostEffects effects={ [ new FXAAEffect() ] } />;

// @ts-expect-error エフェクトでないものはチェーンに入らない
new VRPostEffects( renderer, [ {} ] );

// @ts-expect-error 存在しない preset 名は型エラーになる
applyPreset( effects, 'Bogus' );

// @ts-expect-error 存在しない effect キーは型エラーになる
createEffects( { bogusEffect: { strength: 1 } } );

// @ts-expect-error bloom の存在しないキーは型エラーになる
createEffects( { bloom: { bogus: 1 } } );

// --- 型として名前で import できること ---

const presetName: PresetName = 'Overdrive';
const overrides: EffectOverrides = { bloom: { strength: 1.2 }, toneMapping: { mode: 'Neutral' } };
const fromOverrides = createEffects( overrides );
const bloomOptions: BloomOptions = { strength: 2, radius: 0.8 };
const bloom = new BloomEffect( bloomOptions );
const toneMapping = new ToneMappingEffect( { mode: 'AgX', exposure: 1.1 } );
const strengthFromDefaults: number = DEFAULTS.bloom.strength;
const presetAsOverrides: EffectOverrides = PRESETS[ presetName ];

// @ts-expect-error ToneMappingEffect の mode は union 型に限る
new ToneMappingEffect( { mode: 'Bogus' } );

// --- React: preset/config/effects と ref/onReady ---

const ref = createRef<PostEffectsHandle>();

const withPreset = (
	<PostEffects
		preset="Overdrive"
		enabled
		ref={ ref }
		onReady={ ( readyEffects, manager ) => {

			manager.refresh();
			const chainLength: number = readyEffects.length;
			void chainLength;

			// @ts-expect-error manager に存在しないメソッドは型エラーになる
			manager.bogusMethod();

		} }
	/>
);

ref.current?.setPreset( 'Clean' );
ref.current?.setBypassed( true );
ref.current?.refresh();
ref.current?.dispose();
const handleEffects = ref.current?.effects;
const handleManager = ref.current?.manager;
void handleEffects;
void handleManager;

// @ts-expect-error ref の setPreset も preset 名の union で検証される
ref.current?.setPreset( 'Bogus' );

const props: PostEffectsProps = { preset: 'Retro CRT', config: { bloom: { strength: 1.4 } } };
const withProps = <PostEffects { ...props } />;

// @ts-expect-error 存在しない preset 名は props でも型エラーになる
<PostEffects preset="Bogus" />;

// --- React: children モード（descriptor コンポーネント） ---

const withChildren = (
	<PostEffects>
		<ChromaticAberration strength={ 0.6 } center={ [ 0.5, 0.5 ] } />
		<Bloom strength={ 2 } />
		<ToneMapping mode="AgX" />
		<FilmGrain enabled intensity={ 0.2 } />
		<FXAA />
		<LensFlare source="bloom" />
	</PostEffects>
);

// descriptor の静的マーカーが型に残っていること
const bloomEffectKey: 'bloom' = Bloom.effectKey;
const bloomEffectClass: typeof BloomEffect = Bloom.effectClass;
void bloomEffectKey;
void bloomEffectClass;

// @ts-expect-error descriptor に存在しない prop は型エラーになる
<Bloom bogus={ 1 } />;

// @ts-expect-error descriptor の prop の型違い（文字列）は型エラーになる
<Bloom strength="x" />;

export {
	bloomAsAny,
	bypassed,
	bloom,
	chainFromCreate,
	fromOverrides,
	fxaaAsAny,
	mixedChain,
	postMixed,
	withFxaaChain,
	hasToneMapping,
	post,
	postWithChain,
	presetAsOverrides,
	strengthFromDefaults,
	toneMapping,
	withChildren,
	withPreset,
	withProps
};
