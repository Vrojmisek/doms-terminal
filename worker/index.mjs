import { handlePublicApi } from './public-api.mjs';

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname.startsWith('/api/')) return handlePublicApi(request);
    return env.ASSETS.fetch(request);
  },
};
