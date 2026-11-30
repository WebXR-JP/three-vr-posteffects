import React, { useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

import { PostEffects, PRESETS } from '../../src/react/index.js';

function hdr( r, g, b ) {

	return new THREE.Color().setRGB( r, g, b, THREE.LinearSRGBColorSpace );

}

const PINK = hdr( 1.7, 0.18, 2.1 );
const ICE = hdr( 0.3, 0.95, 2.2 );
const VIOLET = hdr( 0.65, 0.22, 2.4 );

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function Stars() {

	const positions = useMemo( () => {

		const array = new Float32Array( 1800 * 3 );

		for ( let i = 0; i < 1800; i ++ ) {

			const radius = 25 + Math.random() * 60;
			const theta = Math.random() * Math.PI * 2;
			const phi = Math.acos( Math.random() * 0.95 );

			array[ i * 3 + 0 ] = radius * Math.sin( phi ) * Math.cos( theta );
			array[ i * 3 + 1 ] = radius * Math.cos( phi ) * 0.75 + 8;
			array[ i * 3 + 2 ] = radius * Math.sin( phi ) * Math.sin( theta );

		}

		return array;

	}, [] );

	return (
		<points frustumCulled={ false }>
			<bufferGeometry>
				<bufferAttribute attach="attributes-position" args={ [ positions, 3 ] } />
			</bufferGeometry>
			<pointsMaterial
				color="#b9a6ff"
				size={ 0.07 }
				sizeAttenuation
				transparent
				opacity={ 0.9 }
				depthWrite={ false }
				blending={ THREE.AdditiveBlending }
			/>
		</points>
	);

}

function NeonShapes() {

	const group = useRef();

	useFrame( ( state, delta ) => {

		if ( group.current === null ) return;

		group.current.rotation.y += delta * 0.18;
		group.current.rotation.x = Math.sin( state.clock.elapsedTime * 0.3 ) * 0.08;

	} );

	return (
		<group ref={ group } position={ [ 0, 1.7, 0 ] }>
			<mesh>
				<torusKnotGeometry args={ [ 1.0, 0.28, 180, 24 ] } />
				<meshStandardMaterial
					color="#12031f"
					emissive="#ff3fc8"
					emissiveIntensity={ 2.4 }
					metalness={ 0.85 }
					roughness={ 0.18 }
				/>
			</mesh>

			<mesh rotation={ [ Math.PI / 2, 0, 0 ] }>
				<torusGeometry args={ [ 2.2, 0.035, 12, 160 ] } />
				<meshBasicMaterial color={ ICE } toneMapped={ false } />
			</mesh>

			<mesh rotation={ [ Math.PI / 2.4, 0.4, 0.2 ] }>
				<torusGeometry args={ [ 2.7, 0.022, 10, 160 ] } />
				<meshBasicMaterial color={ VIOLET } toneMapped={ false } />
			</mesh>

			<mesh position={ [ - 2.9, 0.2, - 1.2 ] }>
				<icosahedronGeometry args={ [ 0.32, 0 ] } />
				<meshStandardMaterial color="#140624" emissive="#4f6dff" emissiveIntensity={ 2.4 } roughness={ 0.3 } />
			</mesh>

			<mesh position={ [ 2.9, - 0.4, - 0.8 ] }>
				<octahedronGeometry args={ [ 0.38, 0 ] } />
				<meshStandardMaterial color="#140624" emissive="#ff9ee8" emissiveIntensity={ 2.6 } roughness={ 0.3 } />
			</mesh>
		</group>
	);

}

function GateFrames() {

	const pillars = [
		{ x: - 3.0, color: PINK },
		{ x: - 1.4, color: ICE },
		{ x: 1.4, color: ICE },
		{ x: 3.0, color: PINK }
	];

	return (
		<group position={ [ 0, 0, - 5 ] }>
			{ pillars.map( ( pillar, index ) => (
				<mesh key={ index } position={ [ pillar.x, 3, 0 ] }>
					<boxGeometry args={ [ 0.07, 6, 0.07 ] } />
					<meshBasicMaterial color={ pillar.color } toneMapped={ false } />
				</mesh>
			) ) }
			<mesh position={ [ 0, 6, 0 ] }>
				<boxGeometry args={ [ 6.2, 0.08, 0.08 ] } />
				<meshBasicMaterial color={ VIOLET } toneMapped={ false } />
			</mesh>
		</group>
	);

}

function CameraRig() {

	const camera = useThree( ( state ) => state.camera );

	useFrame( ( state ) => {

		if ( state.gl.xr.isPresenting ) return;

		const t = state.clock.elapsedTime * 0.14;
		camera.position.set( Math.sin( t ) * 6.5, 2.1 + Math.sin( t * 0.7 ) * 0.35, Math.cos( t ) * 6.5 );
		camera.lookAt( 0, 1.8, 0 );

	} );

	return null;

}

function Scene() {

	return (
		<>
			<color attach="background" args={ [ '#07020f' ] } />
			<fogExp2 attach="fog" args={ [ '#2b0f52', 0.022 ] } />

			<ambientLight intensity={ 0.35 } color="#7b4cff" />
			<pointLight position={ [ 0, 3, 2 ] } intensity={ 35 } color="#ff3fc8" distance={ 18 } decay={ 2 } />
			<pointLight position={ [ - 4, 2, - 3 ] } intensity={ 25 } color="#4f6dff" distance={ 20 } decay={ 2 } />
			<pointLight position={ [ 4, 4, - 4 ] } intensity={ 30 } color="#9fc0ff" distance={ 22 } decay={ 2 } />

			<Stars />
			<GateFrames />
			<NeonShapes />

			<mesh rotation={ [ - Math.PI / 2, 0, 0 ] } position={ [ 0, - 0.55, 0 ] }>
				<planeGeometry args={ [ 80, 80 ] } />
				<meshStandardMaterial color="#07040d" metalness={ 0.9 } roughness={ 0.16 } />
			</mesh>

			<gridHelper
				args={ [ 60, 60, '#6a2bff', '#220a44' ] }
				position={ [ 0, - 0.54, 0 ] }
				material-transparent
				material-opacity={ 0.3 }
				material-depthWrite={ false }
			/>

			<CameraRig />
		</>
	);

}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

function App() {

	const [ preset, setPreset ] = useState( 'Neon Dream' );
	const [ enabled, setEnabled ] = useState( true );
	const [ bloomStrength, setBloomStrength ] = useState( 0.65 );

	const config = useMemo( () => {

		if ( preset === '' ) {

			// No preset: start from an all-disabled chain and enable a few
			// effects explicitly through config.
			return {
				bloom: { enabled: true, strength: bloomStrength },
				toneMapping: { enabled: true }
			};

		}

		return { bloom: { strength: bloomStrength } };

	}, [ preset, bloomStrength ] );

	return (
		<>
			<div className="overlay">
				<div className="panel">
					<h1>R3F × @webxr-jp/three-vr-posteffects</h1>

					<div className="row">
						<label htmlFor="preset">Preset</label>
						<select id="preset" value={ preset } onChange={ ( event ) => setPreset( event.target.value ) }>
							<option value="">Config only</option>
							{ Object.keys( PRESETS ).map( ( name ) => <option key={ name } value={ name }>{ name }</option> ) }
						</select>
					</div>

					<div className="row">
						<label htmlFor="bloom">Bloom</label>
						<input
							id="bloom"
							type="range"
							min="0"
							max="3"
							step="0.01"
							value={ bloomStrength }
							onChange={ ( event ) => setBloomStrength( Number( event.target.value ) ) }
						/>
						<span className="value">{ bloomStrength.toFixed( 2 ) }</span>
					</div>

					<div className="row">
						<label htmlFor="enabled">Post effects</label>
						<input
							id="enabled"
							type="checkbox"
							checked={ enabled }
							onChange={ ( event ) => setEnabled( event.target.checked ) }
						/>
					</div>

					<p className="note">
						&lt;PostEffects preset=… config=… enabled=… /&gt; が
						renderer.setEffects() を管理します。
					</p>
				</div>

				<div className="status">
					{ enabled ? 'post: on' : 'post: bypassed' } · { preset === '' ? 'config only' : preset }
				</div>
			</div>

			<Canvas
				gl={ {
					antialias: true,
					outputBufferType: THREE.HalfFloatType,
					powerPreference: 'high-performance'
				} }
				camera={ { position: [ 0, 2.1, 6.5 ], fov: 60, near: 0.1, far: 200 } }
				dpr={ [ 1, 2 ] }
			>
				<Scene />
				<PostEffects
					preset={ preset === '' ? undefined : preset }
					config={ config }
					enabled={ enabled }
				/>
			</Canvas>
		</>
	);

}

createRoot( document.getElementById( 'root' ) ).render(
	<React.StrictMode>
		<App />
	</React.StrictMode>
);
