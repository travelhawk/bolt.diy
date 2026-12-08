import type { RouteConfig } from '@react-router/dev/routes';

/*
 * React Router's file-route helper currently pulls CommonJS lodash modules into
 * its ESM config runner, which prevents the dev server from starting. Keep the
 * same flat route URLs in a plain config until the upstream loader handles
 * those dependencies correctly.
 */
export default [
  {
    file: 'routes/_index.tsx',
    children: [
      { file: 'routes/chat-home.tsx', index: true },
      { file: 'routes/chat.$id.tsx', path: 'chat/:id' },
    ],
  },
  { file: 'routes/git.tsx', path: '/git' },
  { file: 'routes/starter.tsx', path: '/starter' },
  { file: 'routes/well-known.chrome-devtools.ts', path: '/.well-known/appspecific/com.chrome.devtools.json' },
  { file: 'routes/webcontainer.connect.$id.tsx', path: '/webcontainer/connect/:id' },
  { file: 'routes/webcontainer.preview.$id.tsx', path: '/webcontainer/preview/:id' },
  { file: 'routes/api.bug-report.ts', path: '/api/bug-report' },
  { file: 'routes/api.chat.ts', path: '/api/chat' },
  { file: 'routes/api.check-env-key.ts', path: '/api/check-env-key' },
  { file: 'routes/api.configured-providers.ts', path: '/api/configured-providers' },
  { file: 'routes/api.enhancer.ts', path: '/api/enhancer' },
  { file: 'routes/api.export-api-keys.ts', path: '/api/export-api-keys' },
  { file: 'routes/api.git-info.ts', path: '/api/git-info' },
  { file: 'routes/api.git-proxy.$.ts', path: '/api/git-proxy/*' },
  { file: 'routes/api.github-branches.ts', path: '/api/github-branches' },
  { file: 'routes/api.github-stats.ts', path: '/api/github-stats' },
  { file: 'routes/api.github-template.ts', path: '/api/github-template' },
  { file: 'routes/api.github-user.ts', path: '/api/github-user' },
  { file: 'routes/api.gitlab-branches.ts', path: '/api/gitlab-branches' },
  { file: 'routes/api.gitlab-projects.ts', path: '/api/gitlab-projects' },
  { file: 'routes/api.health.ts', path: '/api/health' },
  { file: 'routes/api.llmcall.ts', path: '/api/llmcall' },
  { file: 'routes/api.mcp-check.ts', path: '/api/mcp-check' },
  { file: 'routes/api.mcp-update-config.ts', path: '/api/mcp-update-config' },
  { file: 'routes/api.models.ts', path: '/api/models' },
  { file: 'routes/api.models.$provider.ts', path: '/api/models/:provider' },
  { file: 'routes/api.netlify-deploy.ts', path: '/api/netlify-deploy' },
  { file: 'routes/api.netlify-user.ts', path: '/api/netlify-user' },
  { file: 'routes/api.supabase.ts', path: '/api/supabase' },
  { file: 'routes/api.supabase.query.ts', path: '/api/supabase/query' },
  { file: 'routes/api.supabase.variables.ts', path: '/api/supabase/variables' },
  { file: 'routes/api.system.diagnostics.ts', path: '/api/system/diagnostics' },
  { file: 'routes/api.system.disk-info.ts', path: '/api/system/disk-info' },
  { file: 'routes/api.system.git-info.ts', path: '/api/system/git-info' },
  { file: 'routes/api.update.ts', path: '/api/update' },
  { file: 'routes/api.vercel-deploy.ts', path: '/api/vercel-deploy' },
  { file: 'routes/api.vercel-user.ts', path: '/api/vercel-user' },
  { file: 'routes/api.web-search.ts', path: '/api/web-search' },

  // Code-Raum (classroom) participant pages
  { file: 'routes/classroom.join.tsx', path: '/r/:slug' },
  { file: 'routes/classroom.start.tsx', path: '/start' },

  // Code-Raum (classroom) pages
  { file: 'routes/classroom.share.tsx', path: '/s/:id' },

  // Code-Raum (classroom) admin pages
  { file: 'routes/classroom.admin.login.tsx', path: '/admin/login' },
  { file: 'routes/classroom.admin.tsx', path: '/admin' },
  { file: 'routes/classroom.admin.rooms.new.tsx', path: '/admin/rooms/new' },
  { file: 'routes/classroom.admin.rooms.$id.tsx', path: '/admin/rooms/:id' },
  { file: 'routes/classroom.admin.rooms.$id.beamer.tsx', path: '/admin/rooms/:id/beamer' },

  // Code-Raum (classroom) APIs
  { file: 'routes/api.classroom.join.ts', path: '/api/classroom/join' },
  { file: 'routes/api.classroom.leave.ts', path: '/api/classroom/leave' },
  { file: 'routes/api.classroom.me.ts', path: '/api/classroom/me' },
  { file: 'routes/api.classroom.share.ts', path: '/api/classroom/share' },
  { file: 'routes/api.classroom.share.$id.ts', path: '/api/classroom/share/:id' },
  { file: 'routes/api.classroom.admin.login.ts', path: '/api/classroom/admin/login' },
  { file: 'routes/api.classroom.admin.logout.ts', path: '/api/classroom/admin/logout' },
  { file: 'routes/api.classroom.admin.models.ts', path: '/api/classroom/admin/models' },
  { file: 'routes/api.classroom.admin.overview.ts', path: '/api/classroom/admin/overview' },
  { file: 'routes/api.classroom.admin.rooms.ts', path: '/api/classroom/admin/rooms' },
  { file: 'routes/api.classroom.admin.rooms.$id.ts', path: '/api/classroom/admin/rooms/:id' },
  { file: 'routes/api.classroom.admin.rooms.$id.close.ts', path: '/api/classroom/admin/rooms/:id/close' },
  { file: 'routes/api.classroom.admin.rooms.$id.duplicate.ts', path: '/api/classroom/admin/rooms/:id/duplicate' },
  { file: 'routes/api.classroom.admin.rooms.$id.password.ts', path: '/api/classroom/admin/rooms/:id/password' },
  { file: 'routes/api.classroom.admin.rooms.$id.usage.ts', path: '/api/classroom/admin/rooms/:id/usage' },
  { file: 'routes/api.classroom.admin.rooms.$id.shares.ts', path: '/api/classroom/admin/rooms/:id/shares' },
  { file: 'routes/api.classroom.admin.rooms.$id.join.ts', path: '/api/classroom/admin/rooms/:id/join' },
  { file: 'routes/api.classroom.admin.shares.ts', path: '/api/classroom/admin/shares' },
  { file: 'routes/api.classroom.admin.shares.$id.ts', path: '/api/classroom/admin/shares/:id' },

  // Code-Raum (classroom) room tasks (FR-17)
  { file: 'routes/api.classroom.tasks.ts', path: '/api/classroom/tasks' },
  { file: 'routes/api.classroom.task-images.$id.ts', path: '/api/classroom/task-images/:id' },
  { file: 'routes/api.classroom.admin.rooms.$id.tasks.ts', path: '/api/classroom/admin/rooms/:id/tasks' },
  { file: 'routes/api.classroom.admin.tasks.$id.ts', path: '/api/classroom/admin/tasks/:id' },
  { file: 'routes/api.classroom.admin.tasks.$id.release.ts', path: '/api/classroom/admin/tasks/:id/release' },
  { file: 'routes/api.classroom.admin.tasks.$id.withdraw.ts', path: '/api/classroom/admin/tasks/:id/withdraw' },
  { file: 'routes/api.classroom.admin.tasks.$id.images.ts', path: '/api/classroom/admin/tasks/:id/images' },
  { file: 'routes/api.classroom.admin.task-images.$id.ts', path: '/api/classroom/admin/task-images/:id' },

  // Code-Raum (classroom) task templates (FR-19)
  { file: 'routes/api.classroom.tasks.$id.template.ts', path: '/api/classroom/tasks/:id/template' },
  { file: 'routes/api.classroom.admin.tasks.$id.template.ts', path: '/api/classroom/admin/tasks/:id/template' },
] satisfies RouteConfig;
