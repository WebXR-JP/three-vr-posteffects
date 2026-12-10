import { chromium } from 'playwright-core';
import http from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const candidates = [
	process.env.CHROME_PATH,
	`${ process.env.HOME }/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`,
	`${ process.env.HOME }/.cache/ms-playwright/chromium-1200/chrome-linux/chrome`,
	'/usr/bin/google-chrome',
	'/usr/bin/google-chrome-stable',
	'/usr/bin/chromium',
	'/usr/bin/chromium-browser',
	'/run/current-system/sw/bin/google-chrome'
];

const executablePath = candidates.find( ( candidate ) => candidate !== undefined && existsSync( candidate ) );

if ( executablePath === undefined ) {

	throw new Error( 'No Chromium found. Set CHROME_PATH=/path/to/chrome.' );

}

const root = new URL( '../dist/', import.meta.url ).pathname;

const MIME = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.svg': 'image/svg+xml'
};

const server = http.createServer( async ( request, response ) => {

	let path = request.url.split( '?' )[ 0 ];

	if ( path === '/' ) path = '/index.html';
	if ( path.endsWith( '/' ) ) path += 'index.html';

	try {

		const body = await readFile( join( root, path ) );
		response.writeHead( 200, { 'Content-Type': MIME[ extname( path ) ] || 'application/octet-stream' } );
		response.end( body );

	} catch {

		response.writeHead( 404 );
		response.end( 'not found' );

	}

} );

await new Promise( ( resolve ) => server.listen( 0, '127.0.0.1', resolve ) );
const url = `http://127.0.0.1:${ server.address().port }/`;

await mkdir( 'test/output', { recursive: true } );

const browser = await chromium.launch( {
	executablePath,
	headless: true,
	args: [
		'--use-gl=angle',
		'--use-angle=swiftshader',
		'--enable-unsafe-swiftshader',
		'--ignore-gpu-blocklist'
	]
} );

const page = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
page.setDefaultTimeout( 120_000 );

const messages = [];
page.on( 'console', ( message ) => messages.push( `[${ message.type() }] ${ message.text() }` ) );
page.on( 'pageerror', ( error ) => messages.push( `[pageerror] ${ error.stack || error.message }` ) );

await page.goto( url, { waitUntil: 'networkidle' } );
await page.waitForTimeout( 3500 );

const info = await page.evaluate( () => ( {
	status: document.querySelector( '#status' )?.textContent,
	hasRenderer: typeof window.renderer !== 'undefined',
	drawCalls: window.renderer?.info?.render?.calls,
	programs: window.renderer?.info?.programs?.length,
	effects: window.effects?.map( ( e ) => ( { key: e.key, enabled: e.enabled } ) ),
	toneMapping: window.renderer?.toneMapping
} ) );

await page.screenshot( { path: 'test/output/desktop.png' } );

// Exercise the stereo preview path (per-eye vignette/chroma/bloom clamp).
await page.evaluate( () => window.setStereoPreview?.( true ) );
await page.waitForTimeout( 2500 );
await page.screenshot( { path: 'test/output/stereo.png' } );

// Enable every effect so each shader permutation is compiled at least once.
await page.evaluate( () => {

	window.setStereoPreview?.( false );
	for ( const effect of window.effects ) effect.enabled = true;
	window.post.refresh();

} );
await page.waitForTimeout( 2500 );
await page.screenshot( { path: 'test/output/all-effects.png' } );

// Presets and every tone mapping mode.
for ( const name of [ 'Clean', 'Retro CRT', 'Dream Trail', 'Overdrive', 'Neon Dream' ] ) {

	await page.evaluate( ( preset ) => window.setPreset?.( preset ), name );
	await page.waitForTimeout( 700 );
	await page.screenshot( { path: `test/output/preset-${ name.replace( / /g, '-' ) }.png` } );

}

for ( const mode of [ 'AgX', 'Neutral', 'Reinhard', 'Linear', 'None', 'ACES' ] ) {

	await page.evaluate( ( value ) => {

		const effect = window.effects.find( ( e ) => e.key === 'toneMapping' );
		effect.mode = value;
		window.post.refresh();

	}, mode );
	await page.waitForTimeout( 400 );

}

// VRPostEffects bypass map, exercised directly (the React children path
// restores via detach() first, so it cannot reach these branches).
const bypassProbeChecks = await page.evaluate( () => {

	const manager = window.post;
	const original = [ ...window.effects ];
	const originalEnabled = original.map( ( e ) => e.enabled );
	const alternating = original.map( ( _effect, index ) => index % 2 === 0 );
	const checks = {};

	// 1) Alternating enabled flags, then bypass.
	original.forEach( ( effect, index ) => {

		effect.enabled = alternating[ index ];

	} );
	manager.refresh();

	manager.setBypassed( true );
	checks.allOffAfterBypass = original.every( ( e ) => e.enabled === false );

	// 2) Reversed chain via setEffects while bypassed stays bypassed…
	const reversed = [ ...original ].reverse();
	manager.setEffects( reversed );
	checks.allOffAfterReverseSetEffects = reversed.every( ( e ) => e.enabled === false ) && manager.isBypassed === true;

	// 3) …and each instance (not index) gets its own flag back.
	manager.setBypassed( false );
	checks.restoredAfterReverse = original.every( ( e, index ) => e.enabled === alternating[ index ] );

	// 4) Removing an effect while bypassed restores that instance at once.
	manager.setBypassed( true );
	checks.allOffSecondBypass = original.every( ( e ) => e.enabled === false );

	const removed = original[ 0 ]; // alternating[0] === true
	const withoutRemoved = original.slice( 1 );
	manager.setEffects( withoutRemoved );
	checks.removedRestoredImmediately = removed.enabled === true;
	checks.remainingStillOff = withoutRemoved.every( ( e ) => e.enabled === false );

	manager.setBypassed( false );
	checks.remainingRestored = withoutRemoved.every( ( e, index ) => e.enabled === alternating[ index + 1 ] );
	checks.removedStaysRestored = removed.enabled === true;

	// Restore the original chain order and enabled flags.
	manager.setEffects( original );
	original.forEach( ( effect, index ) => {

		effect.enabled = originalEnabled[ index ];

	} );
	manager.refresh();

	return checks;

} );

// Regression check for high-DPI displays: render targets use target pixels
// for viewports, while the canvas uses logical pixels.
const hidpi = await browser.newPage( { viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 } );
hidpi.setDefaultTimeout( 120_000 );
hidpi.on( 'console', ( message ) => messages.push( `[hidpi:${ message.type() }] ${ message.text() }` ) );
hidpi.on( 'pageerror', ( error ) => messages.push( `[hidpi:pageerror] ${ error.stack || error.message }` ) );

await hidpi.goto( url, { waitUntil: 'networkidle' } );
await hidpi.waitForTimeout( 3000 );
await hidpi.evaluate( () => window.setStereoPreview( true ) );
await hidpi.waitForTimeout( 2000 );
await hidpi.screenshot( { path: 'test/output/stereo-hidpi.png' } );
await hidpi.close();

// React Three Fiber component.
const reactPage = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
reactPage.setDefaultTimeout( 120_000 );
reactPage.on( 'console', ( message ) => messages.push( `[react:${ message.type() }] ${ message.text() }` ) );
reactPage.on( 'pageerror', ( error ) => messages.push( `[react:pageerror] ${ error.stack || error.message }` ) );

await reactPage.goto( `${ url }react/`, { waitUntil: 'networkidle' } );
await reactPage.waitForTimeout( 3500 );
await reactPage.screenshot( { path: 'test/output/react.png' } );

// No preset: the internal chain starts all-disabled and config enables bloom.
await reactPage.selectOption( '#preset', '' );
await reactPage.waitForTimeout( 900 );
const configOnlyStatus = await reactPage.textContent( '.status' );
await reactPage.screenshot( { path: 'test/output/react-config-only.png' } );

await reactPage.selectOption( '#preset', 'Retro CRT' );
await reactPage.waitForTimeout( 900 );
await reactPage.screenshot( { path: 'test/output/react-retro.png' } );

await reactPage.uncheck( '#enabled' );
await reactPage.waitForTimeout( 900 );
await reactPage.screenshot( { path: 'test/output/react-bypassed.png' } );

await reactPage.locator( '#bloom' ).evaluate( ( element ) => {

	// React's value tracker ignores a plain `.value =`, so use the native setter.
	const setter = Object.getOwnPropertyDescriptor( HTMLInputElement.prototype, 'value' ).set;
	setter.call( element, '1.6' );
	element.dispatchEvent( new Event( 'input', { bubbles: true } ) );

} );
await reactPage.check( '#enabled' );
await reactPage.selectOption( '#preset', 'Neon Dream' );
await reactPage.waitForTimeout( 900 );
await reactPage.screenshot( { path: 'test/output/react-slider.png' } );

const reactInfo = {
	...( await reactPage.evaluate( () => ( {
		status: document.querySelector( '.status' )?.textContent,
		hasCanvas: document.querySelector( 'canvas' ) !== null,
		presetValue: document.querySelector( '#preset' )?.value,
		bloomValue: document.querySelector( '#bloom' )?.value,
		bloomLabel: document.querySelector( '.value' )?.textContent
	} ) ) ),
	configOnlyStatus
};

await reactPage.close();

// React Three Fiber JSX-children chain (`<PostEffects><Bloom/>…</PostEffects>`).
const childrenPage = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
childrenPage.setDefaultTimeout( 120_000 );
childrenPage.on( 'console', ( message ) => messages.push( `[react-children:${ message.type() }] ${ message.text() }` ) );
childrenPage.on( 'pageerror', ( error ) => messages.push( `[react-children:pageerror] ${ error.stack || error.message }` ) );

await childrenPage.goto( `${ url }react/children.html`, { waitUntil: 'networkidle' } );
await childrenPage.waitForTimeout( 3500 );
await childrenPage.screenshot( { path: 'test/output/react-children.png' } );

const childrenInfo = {};
const childrenChecks = {};

const readChainKeys = () => childrenPage.evaluate( () => window.__chain?.effects?.map( ( e ) => e.key ) ?? null );

const initialKeys = await readChainKeys();
const initialLensFlare = await childrenPage.evaluate( () => {

	const lensFlare = window.__chain?.effects?.find( ( e ) => e.key === 'lensFlare' );

	return { sourceKey: lensFlare?.source?.key ?? null, enabled: lensFlare?.enabled };

} );

childrenInfo.initialKeys = initialKeys;
childrenInfo.initialLensFlare = initialLensFlare;
childrenChecks.initialOrderMatches = JSON.stringify( initialKeys ) ===
	JSON.stringify( [ 'bloom', 'lensFlare', 'toneMapping', 'fxaa', 'vignette', 'scanlines', 'filmGrain' ] );
childrenChecks.initialLensFlareSourceIsBloom = initialLensFlare.sourceKey === 'bloom';

// Bloom strength slider -> prop diff applied without rebuilding the chain.
await childrenPage.locator( '#bloom' ).evaluate( ( element ) => {

	const setter = Object.getOwnPropertyDescriptor( HTMLInputElement.prototype, 'value' ).set;
	setter.call( element, '1.6' );
	element.dispatchEvent( new Event( 'input', { bubbles: true } ) );

} );
await childrenPage.waitForTimeout( 900 );

const bloomStrength = await childrenPage.evaluate( () =>
	window.__chain?.effects?.find( ( e ) => e.key === 'bloom' )?.strength );

childrenInfo.bloomStrength = bloomStrength;
childrenChecks.bloomStrengthApplied = bloomStrength === 1.6;

// Adding <Afterimage/> prepends it; removing it restores the previous order.
await childrenPage.check( '#afterimage' );
await childrenPage.waitForTimeout( 900 );
const withAfterimageKeys = await readChainKeys();
childrenInfo.withAfterimageKeys = withAfterimageKeys;
childrenChecks.afterimageAdded = Array.isArray( withAfterimageKeys ) &&
	withAfterimageKeys[ 0 ] === 'afterimage' &&
	JSON.stringify( withAfterimageKeys.slice( 1 ) ) === JSON.stringify( initialKeys );

await childrenPage.uncheck( '#afterimage' );
await childrenPage.waitForTimeout( 900 );
const withoutAfterimageKeys = await readChainKeys();
childrenInfo.withoutAfterimageKeys = withoutAfterimageKeys;
childrenChecks.afterimageRemoved = JSON.stringify( withoutAfterimageKeys ) === JSON.stringify( initialKeys );

// Bypass regression: disable globally, reorder while bypassed, then re-enable.
// Per-effect `enabled` props must be restored to the right instances, and an
// effect with enabled={false} (filmGrain in the demo) must stay off.
await childrenPage.uncheck( '#enabled' );
await childrenPage.waitForTimeout( 900 );

const bypassedEnabled = await childrenPage.evaluate( () =>
	Object.fromEntries( window.__chain.effects.map( ( e ) => [ e.key, e.enabled ] ) ) );

childrenInfo.bypassedEnabled = bypassedEnabled;
childrenChecks.bypassedAllOff = Object.values( bypassedEnabled ).every( ( value ) => value === false );

await childrenPage.check( '#swap' );
await childrenPage.waitForTimeout( 900 );

const swappedKeys = await readChainKeys();
const swappedBypassedEnabled = await childrenPage.evaluate( () =>
	Object.fromEntries( window.__chain.effects.map( ( e ) => [ e.key, e.enabled ] ) ) );

childrenInfo.swappedKeys = swappedKeys;
childrenChecks.swappedOrderMatches = JSON.stringify( swappedKeys ) ===
	JSON.stringify( [ 'bloom', 'lensFlare', 'toneMapping', 'fxaa', 'scanlines', 'vignette', 'filmGrain' ] );
childrenChecks.swappedStillBypassed = Object.values( swappedBypassedEnabled ).every( ( value ) => value === false );

await childrenPage.check( '#enabled' );
await childrenPage.waitForTimeout( 900 );

const restoredEnabled = await childrenPage.evaluate( () =>
	Object.fromEntries( window.__chain.effects.map( ( e ) => [ e.key, e.enabled ] ) ) );

childrenInfo.restoredEnabled = restoredEnabled;
childrenChecks.bypassRestoresProps =
	restoredEnabled.bloom === true &&
	restoredEnabled.lensFlare === true &&
	restoredEnabled.toneMapping === true &&
	restoredEnabled.fxaa === true &&
	restoredEnabled.vignette === true &&
	restoredEnabled.scanlines === true &&
	restoredEnabled.filmGrain === false;

// Per-effect `enabled` prop toggles follow the prop in place.
await childrenPage.evaluate( () => {

	window.__grainBefore = window.__chain.effects.find( ( e ) => e.key === 'filmGrain' );

} );

await childrenPage.check( '#grainEnabled' );
await childrenPage.waitForTimeout( 900 );
const grainOn = await childrenPage.evaluate( () => {

	const effect = window.__chain.effects.find( ( e ) => e.key === 'filmGrain' );

	return { enabled: effect.enabled, sameInstance: effect === window.__grainBefore };

} );

await childrenPage.uncheck( '#grainEnabled' );
await childrenPage.waitForTimeout( 900 );
const grainOff = await childrenPage.evaluate( () => {

	const effect = window.__chain.effects.find( ( e ) => e.key === 'filmGrain' );

	return { enabled: effect.enabled, sameInstance: effect === window.__grainBefore };

} );

childrenInfo.grainOn = grainOn;
childrenInfo.grainOff = grainOff;
childrenChecks.grainEnabledFollowsProp = grainOn.enabled === true && grainOff.enabled === false;
childrenChecks.grainInstanceReused = grainOn.sameInstance === true && grainOff.sameInstance === true;

// intensity={ on ? 0.3 : undefined }: undefined means unspecified, so
// switching off resets to the DEFAULTS value (0.12) via prop removal.
await childrenPage.check( '#grainIntensity' );
await childrenPage.waitForTimeout( 900 );
const grainIntensityOn = await childrenPage.evaluate( () =>
	window.__chain.effects.find( ( e ) => e.key === 'filmGrain' )?.intensity );

await childrenPage.uncheck( '#grainIntensity' );
await childrenPage.waitForTimeout( 900 );
const grainIntensityOff = await childrenPage.evaluate( () =>
	window.__chain.effects.find( ( e ) => e.key === 'filmGrain' )?.intensity );

childrenInfo.grainIntensityOn = grainIntensityOn;
childrenInfo.grainIntensityOff = grainIntensityOff;
childrenChecks.grainIntensityApplied = grainIntensityOn === 0.3;
childrenChecks.grainIntensityResetsOnUndefined = grainIntensityOff === 0.12;

// Toggling the per-effect `enabled` prop while globally bypassed must update
// the bypass snapshot, not the (stale) value restored on unbypass.
await childrenPage.uncheck( '#enabled' );
await childrenPage.waitForTimeout( 900 );
await childrenPage.check( '#grainEnabled' );
await childrenPage.waitForTimeout( 900 );
const grainWhileBypassed = await childrenPage.evaluate( () =>
	window.__chain.effects.find( ( e ) => e.key === 'filmGrain' )?.enabled );

await childrenPage.check( '#enabled' );
await childrenPage.waitForTimeout( 900 );
const grainAfterBypass = await childrenPage.evaluate( () =>
	window.__chain.effects.find( ( e ) => e.key === 'filmGrain' )?.enabled );

childrenInfo.grainWhileBypassed = grainWhileBypassed;
childrenInfo.grainAfterBypass = grainAfterBypass;
childrenChecks.grainEnabledWhileBypassedStaysOff = grainWhileBypassed === false;
childrenChecks.grainEnabledWhileBypassedRestored = grainAfterBypass === true;

await childrenPage.uncheck( '#grainEnabled' );
await childrenPage.waitForTimeout( 900 );

// Moving Bloom to the end reorders instances in place (same objects) and
// LensFlare loses its preceding-Bloom source until Bloom moves back.
await childrenPage.evaluate( () => {

	window.__ids = new Map( window.__chain.effects.map( ( e ) => [ e.key, e ] ) );

} );

await childrenPage.check( '#bloomLast' );
await childrenPage.waitForTimeout( 900 );
const bloomMoved = await childrenPage.evaluate( () => {

	const find = ( key ) => window.__chain.effects.find( ( e ) => e.key === key );

	return {
		keys: window.__chain.effects.map( ( e ) => e.key ),
		lensFlareSource: find( 'lensFlare' )?.source ?? null,
		sameBloom: find( 'bloom' ) === window.__ids.get( 'bloom' ),
		sameVignette: find( 'vignette' ) === window.__ids.get( 'vignette' ),
		sameScanlines: find( 'scanlines' ) === window.__ids.get( 'scanlines' )
	};

} );

childrenInfo.bloomMoved = bloomMoved;
childrenChecks.bloomMovedToEnd = Array.isArray( bloomMoved.keys ) && bloomMoved.keys[ bloomMoved.keys.length - 1 ] === 'bloom';
childrenChecks.lensFlareSourceNullWhenBloomAfter = bloomMoved.lensFlareSource === null;
childrenChecks.instancesReusedOnReorder = bloomMoved.sameBloom === true &&
	bloomMoved.sameVignette === true &&
	bloomMoved.sameScanlines === true;

await childrenPage.uncheck( '#bloomLast' );
await childrenPage.waitForTimeout( 900 );
const bloomRestored = await childrenPage.evaluate( () => {

	const find = ( key ) => window.__chain.effects.find( ( e ) => e.key === key );

	return {
		keys: window.__chain.effects.map( ( e ) => e.key ),
		sourceIsBloom: find( 'lensFlare' )?.source === find( 'bloom' ),
		sourceIsStoredBloom: find( 'lensFlare' )?.source === window.__ids.get( 'bloom' ),
		sameBloom: find( 'bloom' ) === window.__ids.get( 'bloom' ),
		sameVignette: find( 'vignette' ) === window.__ids.get( 'vignette' ),
		sameScanlines: find( 'scanlines' ) === window.__ids.get( 'scanlines' )
	};

} );

childrenInfo.bloomRestored = bloomRestored;
childrenChecks.lensFlareSourceRestored = bloomRestored.sourceIsBloom === true && bloomRestored.sourceIsStoredBloom === true;
childrenChecks.instancesReusedOnReorder = childrenChecks.instancesReusedOnReorder &&
	bloomRestored.sameBloom === true &&
	bloomRestored.sameVignette === true &&
	bloomRestored.sameScanlines === true;

// children={null} is an explicit empty chain (not the fallback chain).
const keysBeforeEmpty = await readChainKeys();

await childrenPage.uncheck( '#empty' );
await childrenPage.waitForTimeout( 900 );
const emptyLength = await childrenPage.evaluate( () => window.__chain?.effects?.length ?? null );

childrenInfo.emptyLength = emptyLength;
childrenChecks.emptyChainWhenNull = emptyLength === 0;

await childrenPage.check( '#empty' );
await childrenPage.waitForTimeout( 900 );
const keysAfterEmpty = await readChainKeys();

childrenInfo.keysAfterEmpty = keysAfterEmpty;
childrenChecks.chainRestoredAfterEmpty = JSON.stringify( keysAfterEmpty ) === JSON.stringify( keysBeforeEmpty );

await childrenPage.close();

const failures = messages.filter( ( message ) => {

	if ( message.includes( '404' ) ) return false;

	return (
		message.includes( 'pageerror' ) ||
		message.startsWith( '[error]' ) ||
		message.startsWith( '[react:error]' ) ||
		message.startsWith( '[react-children:error]' ) ||
		message.startsWith( '[hidpi:error]' )
	);

} );

const childrenFailures = Object.entries( childrenChecks ).filter( ( [ , passed ] ) => passed !== true );
const bypassProbeFailures = Object.entries( bypassProbeChecks ).filter( ( [ , passed ] ) => passed !== true );

console.log( JSON.stringify( {
	...info,
	react: reactInfo,
	reactChildren: { ...childrenInfo, checks: childrenChecks },
	bypassProbeChecks
}, null, 2 ) );
console.log( '--- console ---' );
console.log( messages.join( '\n' ) || '(none)' );

if ( failures.length > 0 ) {

	console.error( `\n${ failures.length } page error(s)` );
	process.exitCode = 1;

}

if ( childrenFailures.length > 0 ) {

	console.error( `\n${ childrenFailures.length } react-children check(s) failed: ${ childrenFailures.map( ( [ name ] ) => name ).join( ', ' ) }` );
	process.exitCode = 1;

}

if ( bypassProbeFailures.length > 0 ) {

	console.error( `\n${ bypassProbeFailures.length } bypass probe check(s) failed: ${ bypassProbeFailures.map( ( [ name ] ) => name ).join( ', ' ) }` );
	process.exitCode = 1;

}

await browser.close();
server.close();
