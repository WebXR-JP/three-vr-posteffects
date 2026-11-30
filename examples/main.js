import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import GUI from 'three/addons/libs/lil-gui.module.min.js';

import {
	applyPreset,
	createEffects,
	PRESETS,
	VRPostEffects
} from '../src/index.js';
import { createNeonCity } from './scene.js';

const statusEl = document.getElementById( 'status' );

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer( {
	antialias: true,
	outputBufferType: THREE.HalfFloatType,
	powerPreference: 'high-performance'
} );

renderer.setPixelRatio( Math.min( window.devicePixelRatio, 2 ) );
renderer.setSize( window.innerWidth, window.innerHeight );
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.xr.enabled = true;
document.body.appendChild( renderer.domElement );

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

const { scene, camera, rig, update } = createNeonCity();

const controls = new OrbitControls( camera, renderer.domElement );
controls.target.set( 0, 2.8, - 12 );
controls.enableDamping = true;
controls.maxDistance = 40;
controls.update();

// ---------------------------------------------------------------------------
// Post effects
// ---------------------------------------------------------------------------

const effects = createEffects();
const post = new VRPostEffects( renderer, effects );

// ---------------------------------------------------------------------------
// GUI
// ---------------------------------------------------------------------------

const view = { bypass: false, stereoPreview: false };
const gui = new GUI( { title: '@webxr-jp/three-vr-posteffects', width: 310 } );
const controllers = [];

function add( folder, object, property, ...args ) {

	const controller = folder.add( object, property, ...args );
	controllers.push( controller );
	return controller;

}

gui.add( view, 'bypass' ).name( 'Bypass post (raw)' ).onChange( ( value ) => {

	if ( value === true ) {

		renderer.setEffects( [] );
		renderer.toneMapping = THREE.ACESFilmicToneMapping;

	} else if ( view.stereoPreview !== true ) {

		post.setEffects( effects );

	}

} );

const presetFolder = gui.addFolder( 'Presets' );
const presetState = { current: 'Neon Dream' };

function setPreset( name ) {

	presetState.current = name;
	applyPreset( effects, name );
	refreshGUI();
	refreshPost();

}

add( presetFolder, presetState, 'current', Object.keys( PRESETS ) ).name( 'Preset' ).onChange( setPreset );

function refreshPost() {

	// While the manual SBS preview is active the effects are intentionally not
	// attached to the renderer, so a refresh would re-attach them.
	if ( view.stereoPreview !== true ) post.refresh();

}

function effectFolder( effect, label ) {

	const folder = gui.addFolder( label );
	add( folder, effect, 'enabled' ).name( 'Enabled' ).onChange( refreshPost );
	return folder;

}

{

	const e = effects.find( ( effect ) => effect.key === 'bloom' );
	const f = effectFolder( e, 'Bloom' );
	add( f, e, 'strength', 0, 3, 0.01 );
	add( f, e, 'radius', 0, 1, 0.01 );
	add( f, e, 'threshold', 0, 2, 0.01 );

}

{

	const e = effects.find( ( effect ) => effect.key === 'lensFlare' );
	const f = effectFolder( e, 'Lens Flare' );
	add( f, e, 'intensity', 0, 3, 0.01 );
	add( f, e, 'threshold', 0, 2, 0.01 );
	add( f, e, 'spacing', 0.05, 0.6, 0.01 );
	add( f, e, 'attenuation', 1, 50, 0.5 ).name( 'Ghost falloff' );

}

{

	const e = effects.find( ( effect ) => effect.key === 'chromaticAberration' );
	const f = effectFolder( e, 'Chromatic Aberration' );
	add( f, e, 'strength', 0, 3, 0.01 );
	add( f, e, 'scale', 1, 1.5, 0.005 );

}

{

	const e = effects.find( ( effect ) => effect.key === 'afterimage' );
	const f = effectFolder( e, 'Afterimage' );
	add( f, e, 'damp', 0.5, 0.98, 0.005 );
	add( f, { reset: () => e.reset() }, 'reset' ).name( 'Clear history' );

}

{

	const e = effects.find( ( effect ) => effect.key === 'colorGrade' );
	const f = effectFolder( e, 'Color Grade' );
	add( f, e, 'exposure', 0, 3, 0.01 );
	add( f, e, 'contrast', 0.5, 2, 0.01 );
	add( f, e, 'saturation', 0, 2, 0.01 );
	add( f, e, 'hue', - Math.PI, Math.PI, 0.01 ).name( 'Hue shift' );

}

{

	const e = effects.find( ( effect ) => effect.key === 'toneMapping' );
	const f = effectFolder( e, 'Tone Mapping' );
	add( f, e, 'mode', [ 'ACES', 'AgX', 'Neutral', 'Reinhard', 'Linear', 'None' ] ).onChange( refreshPost );

}

{

	const e = effects.find( ( effect ) => effect.key === 'vignette' );
	const f = effectFolder( e, 'Vignette' );
	add( f, e, 'intensity', 0, 1, 0.01 );
	add( f, e, 'smoothness', 0, 1, 0.01 );

}

{

	const e = effects.find( ( effect ) => effect.key === 'scanlines' );
	const f = effectFolder( e, 'Scanlines' );
	add( f, e, 'intensity', 0, 1, 0.01 );
	add( f, e, 'count', 50, 1000, 1 ).name( 'Line count' );
	add( f, e, 'speed', 0, 10, 0.1 );

}

{

	const e = effects.find( ( effect ) => effect.key === 'filmGrain' );
	const f = effectFolder( e, 'Film Grain' );
	add( f, e, 'intensity', 0, 1, 0.01 );

}

{

	const e = effects.find( ( effect ) => effect.key === 'fxaa' );
	const f = effectFolder( e, 'FXAA' );

}

const viewFolder = gui.addFolder( 'Preview' );

function setStereoPreview( value ) {

	view.stereoPreview = value;

	if ( value === true ) {

		renderer.setEffects( [] );

	} else {

		post.setEffects( effects );

	}

}

viewFolder.add( view, 'stereoPreview' ).name( 'Stereo preview (SBS)' ).onChange( setStereoPreview );

function refreshGUI() {

	// Presets may flip `enabled`, so pull every controller's value again.
	for ( const controller of controllers ) {

		if ( controller.updateDisplay ) controller.updateDisplay();

	}

}

// ---------------------------------------------------------------------------
// Stereo preview: render a side-by-side target and run the effects manually
// ---------------------------------------------------------------------------

const preview = {
	target: new THREE.WebGLRenderTarget( 1, 1, { type: THREE.HalfFloatType, depthBuffer: true } ),
	a: new THREE.WebGLRenderTarget( 1, 1, { type: THREE.HalfFloatType, depthBuffer: false } ),
	b: new THREE.WebGLRenderTarget( 1, 1, { type: THREE.HalfFloatType, depthBuffer: false } ),
	eyeCameras: [ new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera() ]
};

for ( const eye of preview.eyeCameras ) {

	eye.matrixAutoUpdate = false;
	eye.matrixWorldAutoUpdate = false;

}
preview.target.texture.name = 'StereoPreview.target';
preview.a.texture.name = 'StereoPreview.a';
preview.b.texture.name = 'StereoPreview.b';

const copyMaterial = new THREE.ShaderMaterial( {
	uniforms: { uTexture: { value: null } },
	vertexShader: /* glsl */ `
		varying vec2 vUv;
		void main() {
			vUv = uv;
			gl_Position = vec4( position.xy, 0.0, 1.0 );
		}
	`,
	fragmentShader: /* glsl */ `
		uniform sampler2D uTexture;
		varying vec2 vUv;
		void main() {
			gl_FragColor = texture2D( uTexture, vUv );
		}
	`,
	depthTest: false,
	depthWrite: false,
	toneMapped: false
} );

const copyGeometry = new THREE.BufferGeometry();
copyGeometry.setAttribute( 'position', new THREE.Float32BufferAttribute( [ - 1, 3, 0, - 1, - 1, 0, 3, - 1, 0 ], 3 ) );
copyGeometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 2, 0, 0, 2, 0 ], 2 ) );
const copyMesh = new THREE.Mesh( copyGeometry, copyMaterial );
copyMesh.frustumCulled = false;
const copyCamera = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );

const _size = new THREE.Vector2();
const _eyeOffset = new THREE.Matrix4();

function renderStereoPreview() {

	renderer.getDrawingBufferSize( _size );

	const width = Math.max( 2, Math.floor( _size.x ) );
	const height = Math.max( 1, Math.floor( _size.y ) );
	const eyeWidth = Math.max( 1, Math.floor( width / 2 ) );

	// When a render target is bound, setViewport()/setScissor() use target
	// pixels directly (getTargetPixelRatio() returns 1). The canvas, in
	// contrast, expects logical pixels and applies the device pixel ratio.

	if ( preview.target.width !== width || preview.target.height !== height ) {

		preview.target.setSize( width, height );
		preview.a.setSize( width, height );
		preview.b.setSize( width, height );

		// The effects are detached from the renderer while previewing, so their
		// internal targets have to follow the drawing-buffer size manually.
		for ( const effect of effects ) effect.setSize( width, height );

	}

	camera.updateMatrixWorld();

	for ( let i = 0; i < 2; i ++ ) {

		const eye = preview.eyeCameras[ i ];

		eye.fov = camera.fov;
		eye.near = camera.near;
		eye.far = camera.far;
		eye.aspect = eyeWidth / height;
		eye.updateProjectionMatrix();

		eye.matrixWorld.copy( camera.matrixWorld ).multiply( _eyeOffset.makeTranslation( i === 0 ? - 0.032 : 0.032, 0, 0 ) );
		eye.matrixWorldInverse.copy( eye.matrixWorld ).invert();

	}

	// 1. Scene -> side-by-side target, one viewport per eye.
	renderer.setRenderTarget( preview.target );
	renderer.clear();
	renderer.autoClear = false;

	for ( let i = 0; i < 2; i ++ ) {

		renderer.setViewport( i * eyeWidth, 0, eyeWidth, height );
		renderer.setScissor( i * eyeWidth, 0, eyeWidth, height );
		renderer.setScissorTest( true );
		renderer.render( scene, preview.eyeCameras[ i ] );

	}

	renderer.setScissorTest( false );
	renderer.autoClear = true;
	renderer.setRenderTarget( null );
	renderer.setViewport( 0, 0, window.innerWidth, window.innerHeight );
	renderer.setScissor( 0, 0, window.innerWidth, window.innerHeight );

	// 2. Run the same effects on the stereo target, forcing the per-eye layout.
	const previousStereo = effects.map( ( effect ) => effect.stereo );
	for ( const effect of effects ) effect.stereo = true;

	let readBuffer = preview.target;
	let writeBuffer = preview.a;

	for ( const effect of effects ) {

		if ( effect.enabled === false ) continue;

		effect.render( renderer, writeBuffer, readBuffer );

		if ( effect.needsSwap !== false ) {

			const swap = readBuffer;
			readBuffer = writeBuffer;
			writeBuffer = swap;

		}

	}

	for ( let i = 0; i < effects.length; i ++ ) effects[ i ].stereo = previousStereo[ i ];

	// 3. Blit to the canvas. LinearToneMapping makes the output pass run and
	//    only clamp/encode; the chain already did the real tone mapping.
	copyMaterial.uniforms.uTexture.value = readBuffer.texture;

	const previousToneMapping = renderer.toneMapping;
	renderer.toneMapping = THREE.LinearToneMapping;
	renderer.setRenderTarget( null );
	renderer.render( copyMesh, copyCamera );
	renderer.toneMapping = previousToneMapping;

}

// ---------------------------------------------------------------------------
// XR
// ---------------------------------------------------------------------------

const vrButton = VRButton.createButton( renderer );
document.body.appendChild( vrButton );

const afterimage = effects.find( ( effect ) => effect.key === 'afterimage' );

renderer.xr.addEventListener( 'sessionstart', () => {

	// Stand at the entrance of the corridor; the headset provides eye height.
	camera.position.set( 0, 0, 0 );
	camera.quaternion.identity();
	rig.position.set( 0, 0, 0 );
	rig.quaternion.identity();
	afterimage.reset();

} );

renderer.xr.addEventListener( 'sessionend', () => {

	camera.position.set( 0, 1.6, 4 );
	camera.quaternion.identity();
	rig.position.set( 0, 0, 0 );
	rig.quaternion.identity();
	controls.target.set( 0, 2.8, - 12 );
	controls.update();

} );

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------

const timer = new THREE.Timer();
let fpsAccum = 0;
let fpsFrames = 0;

renderer.setAnimationLoop( ( timestamp ) => {

	timer.update( timestamp );
	const dt = Math.min( timer.getDelta(), 0.1 );

	update( dt );

	fpsAccum += dt;
	fpsFrames ++;

	if ( fpsAccum > 0.5 ) {

		const fps = fpsFrames / fpsAccum;
		statusEl.textContent = `${ fps.toFixed( 0 ) } fps · ${ renderer.xr.isPresenting ? 'WebXR' : view.stereoPreview ? 'SBS preview' : 'Desktop' }`;
		fpsAccum = 0;
		fpsFrames = 0;

	}

	if ( renderer.xr.isPresenting ) {

		renderer.render( scene, camera );

	} else if ( view.stereoPreview ) {

		renderStereoPreview();

	} else {

		controls.update();
		renderer.render( scene, camera );

	}

} );

window.addEventListener( 'resize', () => {

	if ( renderer.xr.isPresenting ) return;

	camera.aspect = window.innerWidth / window.innerHeight;
	camera.updateProjectionMatrix();
	renderer.setSize( window.innerWidth, window.innerHeight );

} );

// handy for debugging from the console
Object.assign( window, { THREE, renderer, scene, camera, effects, post, view, setStereoPreview, setPreset } );
