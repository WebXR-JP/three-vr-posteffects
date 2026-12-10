import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// WebXR needs a secure context. `npm run dev` serves HTTPS so a headset on the
// same LAN can open https://<pc>:5173. Set NO_HTTPS=1 for plain localhost.
const useHttps = process.env.NO_HTTPS !== '1';

const input = {
	main: fileURLToPath( new URL( './examples/index.html', import.meta.url ) ),
	react: fileURLToPath( new URL( './examples/react/index.html', import.meta.url ) ),
	'react-children': fileURLToPath( new URL( './examples/react/children.html', import.meta.url ) )
};

export default defineConfig( {
	root: 'examples',
	base: './',
	plugins: [ ...( useHttps ? [ basicSsl() ] : [] ), react() ],
	server: {
		host: true,
		fs: { allow: [ '..' ] }
	},
	resolve: {
		dedupe: [ 'three', 'react', 'react-dom' ]
	},
	build: {
		outDir: '../dist',
		emptyOutDir: true,
		target: 'esnext',
		rollupOptions: { input }
	}
} );
