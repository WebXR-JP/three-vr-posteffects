# @webxr-jp/three-vr-posteffects

[![npm version](https://img.shields.io/npm/v/@webxr-jp/three-vr-posteffects.svg)](https://www.npmjs.com/package/@webxr-jp/three-vr-posteffects)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

`WebGLRenderer.setEffects()` で使える、VR（WebXR）対応のポストプロセス集です。
[webxr-webgpu-renderpipeline-demo](https://github.com/webxr-jp/webxr-webgpu-renderpipeline-demo) の TSL / `RenderPipeline` 向けエフェクトを GLSL と `Effect` インターフェースに移植したものです。

Bloom / Lens Flare / Chromatic Aberration / Afterimage / Color Grade / Tone Mapping / Vignette / Scanlines / Film Grain / FXAA を、デモと同じ順序・同じプリセットで利用できます。
React Three Fiber 用の `<PostEffects>` コンポーネントも同梱しています。

ソースコード: [WebXR-JP/three-vr-posteffects](https://github.com/WebXR-JP/three-vr-posteffects)

## インストール

```bash
npm install @webxr-jp/three-vr-posteffects
```

React Three Fiber の `<PostEffects>` を使う場合は `react` と `@react-three/fiber` も必要です。
通常の WebGL 利用では不要です。

## 必要環境

- three.js **0.182.0 以上**
- `new THREE.WebGLRenderer({ outputBufferType: THREE.HalfFloatType })`
  `setEffects()` は HDR 出力バッファが必要です（既定の `UnsignedByteType` ではエフェクトが適用されません）。
- WebXR は `WebGLRenderer` + 通常の WebXR セッションで動作します。
  three.js r182 / r187 と PICO 4 実機で動作確認しています。
  SBS ステレオプレビューを devicePixelRatio > 1 で使う場合だけ、r187 の
  `setViewport()` / `setScissor()` の pixelRatio 修正が必要です。

## 使い方

```js
import * as THREE from 'three';
import { createEffects, VRPostEffects } from '@webxr-jp/three-vr-posteffects';

const renderer = new THREE.WebGLRenderer( {
	antialias: true,
	outputBufferType: THREE.HalfFloatType
} );

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // VRPostEffects が保存・管理します
renderer.xr.enabled = true;

const effects = createEffects(); // デモの既定チェーン
const post = new VRPostEffects( renderer, effects );

renderer.setAnimationLoop( () => {

	renderer.render( scene, camera );

} );
```

`createEffects()` はデモの既定値（Bloom / Chroma / Vignette / Film Grain / ACES）で、
`afterimage → chromaticAberration → bloom → lensFlare → colorGrade → toneMapping → fxaa → vignette → scanlines → filmGrain`
の順に並んだ配列を返します。

### `setEffects()` を直接使う場合

各エフェクトは three.js の `Effect` 契約（`render` / `setSize` / `enabled` / `needsSwap`）を満たしているので、そのまま渡せます。

```js
import { BloomEffect, VignetteEffect } from '@webxr-jp/three-vr-posteffects';

renderer.setEffects( [
	new BloomEffect( { strength: 1.2, threshold: 0.8 } ),
	new VignetteEffect( { intensity: 0.5 } )
] );
```

`ToneMappingEffect` を含めない場合、トーンマッピングは three.js の最終出力パスが行います。
含める場合は、二重適用を避けるため `renderer.toneMapping = THREE.NoToneMapping` にしてください
（`VRPostEffects` を使うと自動で切り替わります）。

`VRPostEffects` は `refresh()` / `setEffects()` / `setEnabled()` / `setPreset()` / `setBypassed()` / `detach()` / `dispose()` を提供します。
`detach()` はエフェクトを破棄せずにレンダラーから外すため、React の StrictMode / HMR でも安全に再インストールできます。

`OutputPass` は `setEffects()` では不要です。入れると警告が出て二重変換になります。

> `renderer.setEffects( [] )` にすると、`renderer.toneMapping === NoToneMapping` の場合は
> three.js の最終出力パスもスキップされ、sRGB 変換が行われません（画面が暗く見えます）。
> 全エフェクトを一時的に切るだけなら、配列は残したまま各 `effect.enabled = false` にしてください。

## エフェクト

| クラス | `key` | 主なプロパティ | 既定値 |
|---|---|---|---|
| `AfterimageEffect` | `afterimage` | `damp` | 0.85 / off |
| `ChromaticAberrationEffect` | `chromaticAberration` | `strength`, `scale` | 0.3, 1.1 / on |
| `BloomEffect` | `bloom` | `strength`, `radius`, `threshold`, `smoothWidth`, `resolutionScale`, `mips` | 0.9, 0.5, 0.7 / on |
| `LensFlareEffect` | `lensFlare` | `intensity`, `threshold`, `spacing`, `attenuation`, `ghosts`, `tint`, `source` | 1.0, 0.6, 0.25, 25, 4 / off |
| `ColorGradeEffect` | `colorGrade` | `exposure`, `contrast`, `saturation`, `hue` | 1.0, 1.05, 1.15, 0 / on |
| `ToneMappingEffect` | `toneMapping` | `mode`, `exposure` | `ACES` / on |
| `FXAAEffect` | `fxaa` | – | off |
| `VignetteEffect` | `vignette` | `intensity`, `smoothness` | 0.45, 0.6 / on |
| `ScanlinesEffect` | `scanlines` | `intensity`, `count`, `speed` | 0.25, 420, 1 / off |
| `FilmGrainEffect` | `filmGrain` | `intensity` | 0.12 / on |

- `ToneMappingEffect.mode`: `'ACES' | 'AgX' | 'Neutral' | 'Reinhard' | 'Linear' | 'None'`
- 値を書き換えるだけで次フレームに反映されます（uniform 更新のみ）。
- `enabled` の切り替えは `renderer` 側で毎フレーム参照されるため、再コンパイルは不要です。
  ただし `ToneMappingEffect` の有効・無効を切り替えたときは `post.refresh()` を呼んでください。

### プリセットと GUI

```js
import { PRESETS, applyPreset, createEffects, VRPostEffects } from '@webxr-jp/three-vr-posteffects';

const effects = createEffects();
const post = new VRPostEffects( renderer, effects );

applyPreset( effects, 'Retro CRT' ); // 同じオブジェクトのまま値を更新
post.refresh();

console.log( Object.keys( PRESETS ) );
// [ 'Neon Dream', 'Clean', 'Retro CRT', 'Dream Trail', 'Overdrive' ]
```

`createEffects( overrides )` で個別に上書きもできます。

```js
const effects = createEffects( {
	bloom: { strength: 1.6, threshold: 0.5 },
	lensFlare: { enabled: true },
	toneMapping: { mode: 'AgX' }
} );
```

### カスタムエフェクト

`PostEffect` を継承すると、`setEffects()` 互換の 1 パスエフェクトを追加できます。
フラグメントシェーダでは `uTexture` / `vUv` と、下記のステレオ補助関数が使えます。

```js
import * as THREE from 'three';
import { PostEffect } from '@webxr-jp/three-vr-posteffects';

class MyTintEffect extends PostEffect {

	constructor() {

		super( {
			name: 'My Tint',
			key: 'myTint',
			fragmentShader: /* glsl */ `
				uniform sampler2D uTexture;
				uniform vec3 uColor;
				varying vec2 vUv;
				void main() {
					vec4 base = texture2D( uTexture, vUv );
					gl_FragColor = vec4( base.rgb * uColor, base.a );
				}
			`,
			uniforms: { uColor: { value: new THREE.Color( 1.0, 0.8, 1.0 ) } }
		} );

	}

}
```

ステレオ用ヘルパー（`src/core/shaderChunks.js`）:

- `effectEyeLocalUv( uv )` — その目の 0..1 UV
- `effectEyeIndex( uv )` — 左 0 / 右 1
- `effectFullUv( eye, localUv )` — 目ローカル UV をバッファ UV に戻す
- `effectClampToEye( fullUv, referenceUv )` — ブレンドが継ぎ目をまたがないようクランプ
- `effectWrapEye( fullUv, referenceUv )` — 目の範囲内でラップ

## React Three Fiber

`@webxr-jp/three-vr-posteffects/react` から `<PostEffects>` を読み込めます。`<Canvas>` の中で一度置くだけで、
`renderer.setEffects()` のインストール・更新・解除を管理します（何も描画しません）。

```jsx
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { PostEffects } from '@webxr-jp/three-vr-posteffects/react';

export function App() {

	return (
		<Canvas gl={ { antialias: true, outputBufferType: THREE.HalfFloatType } }>
			<Scene />
			<PostEffects preset="Neon Dream" />
		</Canvas>
	);

}
```

**重要**: R3F のレンダラーは `Canvas` の `gl` で `outputBufferType: THREE.HalfFloatType` を指定してください。
`setEffects()` は HDR 出力バッファを必要とし、レンダラー生成後に変更できません。

### Props

| prop | 型 | 説明 |
|---|---|---|
| `preset` | `string` | `PRESETS` の名前。省略時は内部チェーンを全 `enabled: false` で初期化し、`config` で有効化する |
| `config` | `Object` | `DEFAULTS` と同じ形の部分上書き。`preset` の後に適用 |
| `effects` | `Array` | 自前のチェーン（`createEffects()` など）。省略時は内部で既定チェーンを 1 回生成 |
| `enabled` | `boolean` | 既定 `true`。`false` で全エフェクトを一時停止（個別の enabled は復元される） |
| `manageToneMapping` | `boolean` | 既定 `true`。`ToneMappingEffect` 有効中の二重トーンマッピングを防ぐ |
| `onReady` | `(effects, manager) => void` | インストール完了時 |

`config` と `effects` は `useMemo` などで安定させてください。毎レンダー新しいオブジェクトを渡すと、
プリセット・上書きの再適用やチェーンの再インストールが発生します。

`preset` を省略した場合、内部で作られるチェーンは **全エフェクト `enabled: false`** から始まります。
使いたいエフェクトだけ `config` で `enabled: true` にしてください。

```jsx
<PostEffects
	config={ {
		bloom: { enabled: true, strength: 1.2 },
		toneMapping: { enabled: true },
		vignette: { enabled: true }
	} }
/>
```

`effects` を渡した場合は、その配列の `enabled` 状態がそのまま使われます
（`preset` 省略でも強制的に全 off にはしません）。

```jsx
const config = useMemo( () => ( {
	bloom: { strength: 1.2 },
	vignette: { enabled: false }
} ), [] );

<PostEffects preset="Retro CRT" config={ config } />;
```

### 自前のチェーン

```jsx
import { useMemo } from 'react';
import { BloomEffect, PostEffects, VignetteEffect } from '@webxr-jp/three-vr-posteffects/react';

const effects = useMemo( () => [
	new BloomEffect( { strength: 1.2, threshold: 0.8 } ),
	new VignetteEffect( { intensity: 0.4 } )
], [] );

<PostEffects effects={ effects } />;
```

### JSX でチェーンを組む

`<PostEffects>` の子要素に各エフェクトのコンポーネントを並べると、その順序でチェーンを組めます。

```jsx
import {
	Afterimage,
	Bloom,
	FXAA,
	LensFlare,
	PostEffects,
	ToneMapping,
	Vignette
} from '@webxr-jp/three-vr-posteffects/react';

<PostEffects enabled={ enabled } manageToneMapping>
	<Afterimage damp={ 0.9 } />
	<Bloom strength={ 1.8 } />
	<LensFlare />
	<ToneMapping mode="ACES" />
	<FXAA />
	<Vignette intensity={ 0.5 } />
</PostEffects>;
```

- 子要素の順序がそのままレンダリング順です。子コンポーネントは描画されず、フックも使えません（宣言のための記述子です）。
- 子コンポーネントの props 名は各 Effect クラスのコンストラクタ引数と同じです（例: `<Bloom strength radius threshold … />`）。`enabled={ false }` でそのエフェクトだけ無効化できます。
- props を後から削除したり `undefined` を渡したりすると未指定として扱われ、既定値に戻ります（`enabled` は `true`、それ以外は `DEFAULTS` の値。`DEFAULTS` にない項目はそのままです）。`Color` などのオブジェクト値も旧オブジェクトを mutate せず、新しい値を渡してください。
- 同じエフェクトを複数置く場合は、各要素に `key` を付けてください。`key` がないと出現位置で同一性を判定するため、並べ替えや挿入で状態が入れ替わることがあります。
- `<LensFlare />` の `source` にはチェーン内のエフェクトの `key` かその要素の `key`（identity）を文字列で指定できます（例: `source="bloom"`）。省略した場合は直前にある `<Bloom />` に自動リンクします。解決できない場合は `null`（シーンを入力）になり、開発時の警告が出ます。
- 子要素を使う場合は `preset` / `config` は適用されず、開発時の警告が出ます（preset 対応は今後）。`effects` prop と子要素を同時に渡した場合は子要素が優先され、警告が出ます。これらの警告は開発ビルドのみに出て、production ビルドでは出ません。
- `<PostEffects>{ cond ? <Bloom /> : null }</PostEffects>` のように `children` として `null` / `false` を渡した場合は空のチェーンになります（`preset` 等の従来経路には落ちません）。
- 並べ替えやエフェクトの増減を行っても、同じ `key`（または位置）のインスタンスは再利用されます。props の値だけを変えた場合はインスタンスを再構築せずに反映されます（ただし `<Bloom mips={ … } />` の変更は、そのインスタンスの作り直しが必要です）。

### ref

```jsx
const post = useRef( null );

<PostEffects ref={ post } preset="Neon Dream" />;

post.current.setPreset( 'Clean' );
post.current.setBypassed( true );
post.current.effects;   // 現在のチェーン
post.current.manager;   // VRPostEffects
post.current.dispose(); // 明示的に破棄する場合
```

### 注意

- `enabled={ false }` は `setEffects( [] )` ではなく、各エフェクトの `enabled` を退避して
  一括無効化します。three.js の最終 sRGB 出力パスは維持されます。
- `ToneMappingEffect` が有効な間は `renderer.toneMapping` を `NoToneMapping` に保ちます。
  R3F の `flat` などで変更されても毎フレーム補正します。
- Film Grain / Scanlines / Afterimage は時間で動くため、`frameloop="always"` が必要です。
- `@react-three/xr` を使う場合も同じレンダラーに `setEffects()` するだけです。
  XR の side-by-side 判定と目ごとの補正はそのまま動作します。
- `react` と `@react-three/fiber` は optional peer dependency です。通常の WebGL 利用では不要です。
- Next.js などでは `'use client'` 内で `<Canvas>` と一緒に使ってください（R3F 自体がクライアント専用です）。
- アンマウント時は `detach()` のみ行い、エフェクトは破棄しません（StrictMode / HMR 対応）。
  明示的に破棄する場合は `ref` の `dispose()` を呼んでください。

## VR での扱い

WebGL の WebXR では、`setEffects()` の出力バッファは左右の目が横に並んだ
side-by-side テクスチャ（1 枚）として扱われます。画面全体を 1 回のフルスクリーンパスで処理するため、
次の点を目ごとに補正しています。

- **放射状エフェクト**: Vignette / Chromatic Aberration / Lens Flare / Scanlines は、
  テクスチャ全体の中心ではなく「その目の中心」を基準に計算します。
- **Bloom のブラー**: side-by-side の継ぎ目（テクスチャ中央）をまたいでサンプルしないよう、
  ブラーのタップを目の範囲にクランプします。片目だけの明るい部分が反対の目に滲みません。
- **Afterimage**: 履歴バッファは左右で共有しますが、ピクセル単位なので目をまたぐ混色は起きません。
- **FXAA**: 継ぎ目付近の 1〜2px は例外的に左右をまたぐ可能性があります（実用上は目立ちません）。

`PostEffect.stereo` は既定で `'auto'` です。WebXR のビューポート幅から side-by-side を判定します。
ヘッドセットなしで side-by-side プレビューを試す場合は `true` を設定してください。

```js
for ( const effect of effects ) effect.stereo = true; // SBS プレビュー時
```

three.js の WebGL XR が side-by-side の 1 テクスチャを返す構成を前提にしています。
目ごとに独立したレイヤーを返す構成では `camera.viewport.width` が出力幅と等しくなり、
`stereo` は自動で無効になります（各目が別テクスチャなので放射状補正は不要ですが、
`setEffects()` の 1 パスで両眼に適用できるかは three.js / ブラウザ側の対応に依存します）。

### MSAA と解像度スケール

- **MSAA**: `WebGLOutput` のシーン用バッファは `new WebGLRenderer({ antialias: true })` のとき
  4x MSAA になります。デモの「MSAA 4x」トグルに相当するもので、実行中には切り替えられません。
- **レンダースケール**: デモの「Scene Pass Scale」は `setEffects()` のシーンパスには適用できません。
  全体の負荷を下げたい場合は WebXR の `renderer.xr.setFramebufferScaleFactor( 0.8 )` を使ってください。
  Bloom 自体の解像度は `BloomEffect.resolutionScale` で下げられます。

VR では Bloom が最も重いエフェクトです（5 ミップ × 分離ブラー）。
`new BloomEffect({ mips: 3, resolutionScale: 0.5 })` のように負荷を下げるか、
使わないエフェクトを `enabled = false` にしてください。

### UI オーバーレイ

`setEffects()` は「レンダーターゲットが null または XR 出力のとき」に毎回チェーンを実行します。
そのため、ポストプロセスの後に別シーン（VR パネルなど）を `renderer.render()` で重ねると、
そのシーンだけが新しいチェーン入力になります。UI をエフェクトの外に置きたい場合は、
UI を専用の Effect 内で描くか、UI 側のレンダリングを別経路にしてください。
本リポジトリのサンプルは 3D シーンのみを対象にしています。

## サンプル

```bash
npm install
npm run dev
```

- デスクトップ（vanilla）: `https://localhost:5173/`（自己署名証明書の警告は許可）
- React Three Fiber: `https://localhost:5173/react/`
- ヘッドセット: `https://<PCのIP>:5173/`（WebXR のセキュアコンテキスト要件）
- 証明書を使わない場合: `NO_HTTPS=1 npm run dev` → `http://localhost:5173/`

GUI の **Preview → Stereo preview (SBS)** をオンにすると、ヘッドセットなしで
左右 2 眼の side-by-side バッファに対して同じポストプロセスを実行できます。

### ヘッドレスでの確認

`test/run.mjs` は Playwright（Chromium の SwiftShader）でデスクトップ描画・SBS プレビュー・
全エフェクト有効時のシェーダーコンパイル・高 DPI の SBS プレビュー・R3F コンポーネントを確認し、
`test/output/` にスクリーンショットを保存します。

```bash
npm test
# Chromium が見つからない場合
CHROME_PATH=/path/to/chrome npm test
```

## デモ（WebGPU 版）との違い

- TSL ノードではなく GLSL の `ShaderMaterial` で実装しています。
- Bloom は `BloomNode` と同じ 5 ミップの分離ガウシアン（係数・合成ウェイトも同じ）です。
- Lens Flare は、チェーン内の `BloomEffect` が有効なときはその bloom のみのテクスチャを入力にします
  （デモの `lensflare( bloomNode )` と同じ）。単体で使う場合はシーンから直接作ります。
- デモの「Tone Mapping」は `ToneMappingEffect` としてチェーン内に入ります。
  最終出力の sRGB 変換は three.js の出力パスが行います。
- Vignette / Scanlines / Film Grain / FXAA はデモでは sRGB 変換後にかかりますが、
  この実装では線形の表示参照値（トーンマッピング後・sRGB 変換前）に対して実行されます。
  乗算系の見た目はほぼ同じで、FXAA の輝度判定だけ少し差が出ます。
- `MSAA` と `renderScale` は上記のとおり `setEffects()` の制約に合わせて扱いが異なります。

## TypeScript

型定義（`.d.ts`）はソースの JSDoc から生成し、`types/` に同梱して配布します（ランタイムコードは生成時に変更されません）。`npm run build:types` で再生成でき、公開時は `prepack` により自動で生成されます。`BloomOptions` などの各エフェクトの options 型や `EffectOverrides` / `PresetName` はパッケージルートから、`PostEffectsProps` / `PostEffectsHandle` は `/react` エントリから import できます。チェーン要素の型は `AnyEffect`（`PostEffect | FXAAEffect`。FXAAEffect は `PostEffect` を継承しないため union です）で、`createEffects()` の戻りや `VRPostEffects` / `<PostEffects>` の `effects` は `AnyEffect[]` です。型定義は `three` の型を参照するため、TypeScript で利用する場合は利用側でも `@types/three` を入れてください（`three` 本体は型を同梱していません）。

```bash
npm run build:types # JSDoc から types/ を生成
npm run test:types  # types/ を生成してから消費側の型テストを実行
```

## ライセンス

MIT。エフェクトの数式の一部は three.js（MIT）および参照デモの実装に基づいています。
