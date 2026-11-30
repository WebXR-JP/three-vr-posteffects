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

const failures = messages.filter( ( message ) => {

	if ( message.includes( '404' ) ) return false;

	return (
		message.includes( 'pageerror' ) ||
		message.startsWith( '[error]' ) ||
		message.startsWith( '[react:error]' ) ||
		message.startsWith( '[hidpi:error]' )
	);

} );

console.log( JSON.stringify( { ...info, react: reactInfo }, null, 2 ) );
console.log( '--- console ---' );
console.log( messages.join( '\n' ) || '(none)' );

if ( failures.length > 0 ) {

	console.error( `\n${ failures.length } page error(s)` );
	process.exitCode = 1;

}

await browser.close();
server.close();
