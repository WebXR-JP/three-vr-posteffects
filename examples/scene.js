import * as THREE from 'three';

const PINK = new THREE.Color( 0xff3fc8 );
const ICE = new THREE.Color( 0x9fc0ff );
const BLUE = new THREE.Color( 0x4f6dff );
const VIOLET = new THREE.Color( 0x7a3cff );

function hdrColor( r, g, b ) {

	return new THREE.Color().setRGB( r, g, b, THREE.LinearSRGBColorSpace );

}

function mulberry32( seed ) {

	return function () {

		seed |= 0; seed = seed + 0x6D2B79F5 | 0;
		let t = Math.imul( seed ^ seed >>> 15, 1 | seed );
		t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t;
		return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296;

	};

}

/**
 * A compact WebGL take on the reference demo's neon city. Everything is plain
 * three.js (no TSL) so the sample only exercises the post effects.
 */
export function createNeonCity() {

	const scene = new THREE.Scene();
	scene.background = new THREE.Color( 0x07020f );
	scene.fog = new THREE.FogExp2( 0x2b0f52, 0.014 );

	const rand = mulberry32( 20261120 );
	const rr = ( a, b ) => a + ( b - a ) * rand();

	// --- sky -----------------------------------------------------------------

	const sky = new THREE.Mesh(
		new THREE.SphereGeometry( 700, 32, 16 ),
		new THREE.ShaderMaterial( {
			side: THREE.BackSide,
			depthWrite: false,
			uniforms: {
				uTop: { value: new THREE.Color( 0x090217 ) },
				uBottom: { value: new THREE.Color( 0x2a0a4d ) },
				uGlow: { value: new THREE.Color( 0x5b1b8f ) }
			},
			vertexShader: /* glsl */ `
				varying vec3 vDir;
				void main() {
					vDir = normalize( position );
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
				}
			`,
			fragmentShader: /* glsl */ `
				uniform vec3 uTop;
				uniform vec3 uBottom;
				uniform vec3 uGlow;
				varying vec3 vDir;
				void main() {
					float h = clamp( vDir.y * 0.5 + 0.5, 0.0, 1.0 );
					vec3 color = mix( uBottom, uTop, smoothstep( 0.35, 0.95, h ) );
					float horizon = exp( -pow( ( h - 0.48 ) * 6.0, 2.0 ) );
					color += uGlow * horizon * 0.9;
					gl_FragColor = vec4( color, 1.0 );
				}
			`
		} )
	);
	scene.add( sky );

	// --- stars ---------------------------------------------------------------

	const starPositions = [];

	for ( let i = 0; i < 1400; i ++ ) {

		const radius = rr( 120, 500 );
		const theta = rr( 0, Math.PI * 2 );
		const phi = Math.acos( rr( 0.05, 1 ) );

		starPositions.push(
			radius * Math.sin( phi ) * Math.cos( theta ),
			radius * Math.cos( phi ) + 40,
			radius * Math.sin( phi ) * Math.sin( theta )
		);

	}

	const starGeometry = new THREE.BufferGeometry();
	starGeometry.setAttribute( 'position', new THREE.Float32BufferAttribute( starPositions, 3 ) );

	const stars = new THREE.Points( starGeometry, new THREE.PointsMaterial( {
		color: 0xb9a6ff,
		size: 1.5,
		sizeAttenuation: false,
		transparent: true,
		opacity: 0.85,
		depthWrite: false,
		fog: false,
		blending: THREE.AdditiveBlending
	} ) );
	scene.add( stars );

	// --- floor + mirrored world ---------------------------------------------

	const floor = new THREE.Mesh(
		new THREE.PlaneGeometry( 600, 600 ),
		new THREE.MeshStandardMaterial( {
			color: 0x07040d,
			roughness: 0.12,
			metalness: 0.9,
			transparent: true,
			opacity: 0.72
		} )
	);
	floor.rotation.x = - Math.PI / 2;
	scene.add( floor );

	const grid = new THREE.GridHelper( 260, 130, 0x6a2bff, 0x220a44 );
	grid.position.y = 0.012;
	grid.material.transparent = true;
	grid.material.opacity = 0.32;
	grid.material.blending = THREE.AdditiveBlending;
	grid.material.depthWrite = false;
	scene.add( grid );

	// --- buildings -----------------------------------------------------------

	const mirror = new THREE.Group();
	mirror.scale.y = - 1;
	scene.add( mirror );

	const buildings = new THREE.Group();
	scene.add( buildings );

	const buildingGeometry = new THREE.BoxGeometry( 1, 1, 1 );
	const buildingMaterial = new THREE.MeshStandardMaterial( {
		color: 0x0c0617,
		roughness: 0.38,
		metalness: 0.55,
		emissive: 0x1a0633,
		emissiveIntensity: 0.8
	} );

	const buildingCount = 120;
	const buildingMesh = new THREE.InstancedMesh( buildingGeometry, buildingMaterial, buildingCount );
	buildingMesh.frustumCulled = false;

	const windowGeometry = new THREE.BoxGeometry( 1, 1, 1 );
	const windowMaterial = new THREE.MeshBasicMaterial( { toneMapped: true } );
	const windowCount = 320;
	const windowMesh = new THREE.InstancedMesh( windowGeometry, windowMaterial, windowCount );
	windowMesh.frustumCulled = false;

	const matrix = new THREE.Matrix4();
	const position = new THREE.Vector3();
	const quaternion = new THREE.Quaternion();
	const scale = new THREE.Vector3();
	const color = new THREE.Color();

	for ( let i = 0; i < buildingCount; i ++ ) {

		const side = i % 2 === 0 ? - 1 : 1;
		const x = side * rr( 7, 42 );
		const z = rr( - 8, - 150 );
		const width = rr( 2.5, 8 );
		const depth = rr( 2.5, 8 );
		const height = rr( 6, 52 ) * ( 1 - Math.min( 1, Math.abs( z ) / 250 ) );

		position.set( x, height / 2, z );
		scale.set( width, height, depth );
		quaternion.identity();
		matrix.compose( position, quaternion, scale );
		buildingMesh.setMatrixAt( i, matrix );

	}

	for ( let i = 0; i < windowCount; i ++ ) {

		const side = i % 2 === 0 ? - 1 : 1;
		const x = side * rr( 6, 40 );
		const z = rr( - 8, - 150 );
		const y = rr( 0.6, 34 );
		const width = rr( 0.08, 0.22 );
		const height = rr( 0.25, 1.4 );

		position.set( x, y, z );
		scale.set( width, height, width );
		quaternion.identity();
		matrix.compose( position, quaternion, scale );
		windowMesh.setMatrixAt( i, matrix );

		const palette = [ PINK, ICE, BLUE, VIOLET ];
		color.copy( palette[ i % palette.length ] ).multiplyScalar( rr( 1.2, 5.0 ) );
		windowMesh.setColorAt( i, color );

	}

	buildings.add( buildingMesh, windowMesh );

	const buildingsMirror = buildingMesh.clone();
	buildingsMirror.instanceMatrix = buildingMesh.instanceMatrix;
	buildingsMirror.instanceColor = buildingMesh.instanceColor;
	mirror.add( buildingsMirror );

	// --- neon gate -----------------------------------------------------------

	const gate = new THREE.Group();
	gate.position.z = - 30;
	scene.add( gate );

	const gateMaterials = [];
	const pillars = [
		{ x: - 2.2, color: PINK },
		{ x: - 0.75, color: ICE },
		{ x: 0.75, color: ICE },
		{ x: 2.2, color: BLUE }
	];

	for ( const pillar of pillars ) {

		const material = new THREE.MeshBasicMaterial( {
			color: hdrColor( pillar.color.r * 8, pillar.color.g * 8, pillar.color.b * 8 ),
			toneMapped: true
		} );
		gateMaterials.push( { material, base: material.color.clone() } );

		const mesh = new THREE.Mesh( new THREE.CylinderGeometry( 0.075, 0.075, 9.2, 12 ), material );
		mesh.position.set( pillar.x, 4.6, 0 );
		gate.add( mesh );

	}

	const barMaterial = new THREE.MeshBasicMaterial( {
		color: hdrColor( 4.0, 2.8, 6.0 ),
		toneMapped: true
	} );
	gateMaterials.push( { material: barMaterial, base: barMaterial.color.clone() } );

	const bar = new THREE.Mesh( new THREE.BoxGeometry( 4.8, 0.12, 0.12 ), barMaterial );
	bar.position.y = 9.2;
	gate.add( bar );

	const haze = new THREE.Mesh(
		new THREE.PlaneGeometry( 7, 10 ),
		new THREE.MeshBasicMaterial( {
			color: hdrColor( 0.35, 0.1, 0.6 ),
			transparent: true,
			opacity: 0.18,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
			side: THREE.DoubleSide,
			toneMapped: true
		} )
	);
	haze.position.set( 0, 4.8, 0.2 );
	gate.add( haze );

	const gateMirror = gate.clone();
	mirror.add( gateMirror );

	for ( const z of [ 0, - 8, - 16 ] ) {

		const light = new THREE.PointLight( PINK, 30, 24, 1.8 );
		light.position.set( 0, 3.5, z - 22 );
		scene.add( light );

	}

	const iceLight = new THREE.PointLight( ICE, 20, 18, 1.8 );
	iceLight.position.set( 0, 2.0, - 18 );
	scene.add( iceLight );

	// --- rocks ---------------------------------------------------------------

	const rockGeometry = new THREE.IcosahedronGeometry( 1, 0 );
	const rockMaterial = new THREE.MeshStandardMaterial( {
		color: 0x241c33,
		roughness: 0.85,
		metalness: 0.15,
		flatShading: true
	} );
	const rockCount = 24;
	const rocks = new THREE.InstancedMesh( rockGeometry, rockMaterial, rockCount );
	rocks.frustumCulled = false;

	for ( let i = 0; i < rockCount; i ++ ) {

		const side = i % 2 === 0 ? - 1 : 1;
		position.set( side * rr( 3.2, 8 ), rr( 0.05, 0.4 ), rr( - 4, - 60 ) );
		scale.setScalar( rr( 0.2, 1.0 ) );
		quaternion.setFromEuler( new THREE.Euler( rr( 0, 3 ), rr( 0, 3 ), rr( 0, 3 ) ) );
		matrix.compose( position, quaternion, scale );
		rocks.setMatrixAt( i, matrix );

	}

	scene.add( rocks );

	// --- dust ----------------------------------------------------------------

	const dustPositions = [];

	for ( let i = 0; i < 700; i ++ ) {

		dustPositions.push( rr( - 20, 20 ), rr( 0.1, 12 ), rr( - 70, 4 ) );

	}

	const dustGeometry = new THREE.BufferGeometry();
	dustGeometry.setAttribute( 'position', new THREE.Float32BufferAttribute( dustPositions, 3 ) );
	const dust = new THREE.Points( dustGeometry, new THREE.PointsMaterial( {
		color: 0xff9ee8,
		size: 0.03,
		transparent: true,
		opacity: 0.55,
		depthWrite: false,
		blending: THREE.AdditiveBlending
	} ) );
	scene.add( dust );

	// --- lights --------------------------------------------------------------

	scene.add( new THREE.HemisphereLight( 0x6a3cff, 0x12051f, 0.7 ) );

	const moon = new THREE.DirectionalLight( 0xb08cff, 0.5 );
	moon.position.set( - 10, 30, 20 );
	scene.add( moon );

	// --- camera rig ----------------------------------------------------------

	const rig = new THREE.Group();
	scene.add( rig );

	const camera = new THREE.PerspectiveCamera( 70, window.innerWidth / window.innerHeight, 0.05, 1500 );
	camera.position.set( 0, 1.6, 4 );
	rig.add( camera );

	// --- animation -----------------------------------------------------------

	let time = 0;

	function update( dt ) {

		time += dt;

		for ( let i = 0; i < gateMaterials.length; i ++ ) {

			const { material, base } = gateMaterials[ i ];
			const pulse = 0.85 + 0.15 * Math.sin( time * 2.4 + i * 0.8 );
			material.color.copy( base ).multiplyScalar( pulse );

		}

		dust.rotation.y = Math.sin( time * 0.05 ) * 0.05;
		stars.material.opacity = 0.75 + Math.sin( time * 0.7 ) * 0.1;
		haze.material.opacity = 0.14 + Math.sin( time * 1.3 ) * 0.05;

	}

	return { scene, camera, rig, update };

}
