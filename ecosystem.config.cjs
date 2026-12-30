module.exports = {
  apps: [
    {
      name: 'lembar-api',
      cwd: './backend/api',
      script: 'php',
      args: '-S 127.0.0.1:8088 index.php',
      interpreter: 'none',
      autorestart: true,
      max_restarts: 10,
      env: {
        APP_ENV: 'production',
        PHP_CLI_SERVER_WORKERS: '4',
      },
    },
    {
      name: 'lembar-web',
      cwd: './frontend',
      script: 'npx',
      args: 'vite preview --host 0.0.0.0 --port 5173 --strictPort',
      interpreter: 'none',
      autorestart: true,
      max_restarts: 10,
    },
  ],
};
