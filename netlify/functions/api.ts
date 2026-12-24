import serverless from 'serverless-http';
import app, { flushBackgroundTasks } from '../../server';

const serverlessHandler = serverless(app, {
  binary: ['image/*', 'application/octet-stream', 'application/pdf'],
});

export const handler = async (event: any, context: any) => {
  // Ensure Netlify / API Gateway always forwards paths as /api/... so Express routes match
  const rawPath: string = typeof event?.path === 'string' ? event.path : '/';
  let normalizedPath = rawPath;

  if (rawPath.startsWith('/.netlify/functions/api')) {
    const remainder = rawPath.slice('/.netlify/functions/api'.length);
    normalizedPath = remainder.startsWith('/api')
      ? remainder
      : `/api${remainder.startsWith('/') ? remainder : remainder ? `/${remainder}` : ''}`;
  } else if (!rawPath.startsWith('/api')) {
    normalizedPath = `/api${rawPath.startsWith('/') ? rawPath : `/${rawPath}`}`;
  }

  const normalizedEvent = {
    ...event,
    path: normalizedPath,
    rawUrl:
      typeof event?.rawUrl === 'string' && event.rawUrl.includes('/.netlify/functions/api')
        ? event.rawUrl.replace('/.netlify/functions/api', '/api')
        : event?.rawUrl,
  };

  const response = await serverlessHandler(normalizedEvent, context);

  // Flush queued SMTP notification tasks before Netlify freezes the serverless container
  try {
    await flushBackgroundTasks();
  } catch (err: any) {
    console.error('[NETLIFY BACKGROUND FLUSH ERROR]', err?.message || err);
  }

  return response;
};
