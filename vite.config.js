import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// WebXR needs a secure context. `npm run dev` serves HTTPS so a headset on the
// same LAN can open https://<pc>:5173. Set NO_HTTPS=1 for plain localhost.
const useHttps = process.env.NO_HTTPS !== '1';

export default defineConfig( {
	root: 'examples',
	base: './',
	plugins: useHttps ? [ basicSsl() ] : [],
	server: {
		host: true,
		fs: { allow: [ '..' ] }
	},
	build: {
		outDir: '../dist',
		emptyOutDir: true,
		target: 'esnext'
	}
} );
