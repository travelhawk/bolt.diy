import { useStore } from '@nanostores/react';
import { motion } from 'framer-motion';
import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'react-toastify';
import { ServiceConnectionCard } from '~/components/@settings/shared/ServiceConnectionCard';
import { ServiceResourceList } from '~/components/@settings/shared/ServiceResourceList';
import { ServiceStatsPanel } from '~/components/@settings/shared/ServiceStatsPanel';
import { Button } from '~/components/ui/Button';
import { useConnectionTest } from '~/lib/hooks/useConnectionTest';
import { t, useT } from '~/lib/i18n';
import {
  vercelConnection,
  updateVercelConnection,
  initializeVercelConnection,
  isConnecting as vercelConnecting,
  isFetchingStats,
  fetchVercelStatsViaAPI,
} from '~/lib/stores/vercel';
import type { VercelUser, VercelProject } from '~/types/vercel';

// Vercel logo SVG component
const VercelLogo = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5">
    <path fill="currentColor" d="m12 2 10 18H2z" />
  </svg>
);

function requestVercelUser(token: string) {
  return fetch('https://api.vercel.com/v2/user', {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
}

export default function VercelTab() {
  const tr = useT();
  const connection = useStore(vercelConnection);
  const isConnecting = useStore(vercelConnecting);
  const isLoadingStats = useStore(isFetchingStats);

  // Local state for UI
  const [isStatsExpanded, setIsStatsExpanded] = useState(true);
  const [isProjectsExpanded, setIsProjectsExpanded] = useState(true);
  const [tokenInput, setTokenInput] = useState('');

  // Service-specific connection logic
  const handleConnect = async (): Promise<void> => {
    if (!tokenInput.trim()) {
      toast.error(t('Please provide a valid Vercel token'));
      return;
    }

    try {
      // Test connection
      const response = await requestVercelUser(tokenInput);

      if (!response.ok) {
        throw new Error(t('Connection failed: {status}', { status: `${response.status} ${response.statusText}` }));
      }

      const userData = (await response.json()) as any;

      // Normalize user data structure (Vercel API can return nested or flat user)
      const normalizedUser: VercelUser = userData.user || {
        id: userData.id,
        username: userData.username,
        email: userData.email,
        name: userData.name,
        avatar: userData.avatar,
      };

      // Update connection
      updateVercelConnection({
        user: normalizedUser,
        token: tokenInput,
      });

      // Fetch stats
      await fetchVercelStatsViaAPI(tokenInput);

      toast.success(
        t('Connected to Vercel as {account}', { account: normalizedUser.username || normalizedUser.email }),
      );
      setTokenInput(''); // Clear input after successful connection
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('Failed to connect to Vercel');
      toast.error(errorMessage);
      throw error;
    }
  };

  const handleDisconnect = async (): Promise<void> => {
    updateVercelConnection({
      user: null,
      token: '',
      stats: undefined,
    });

    // Clear localStorage
    if (typeof window !== 'undefined') {
      localStorage.removeItem('vercel_connection');
    }

    toast.success(t('Disconnected from Vercel'));
  };

  const handleRefreshStats = async (): Promise<void> => {
    if (!connection.token) {
      throw new Error(t('No connection available'));
    }

    await fetchVercelStatsViaAPI(connection.token);
    toast.success(t('Vercel stats refreshed'));
  };

  const { testResult: connectionTest, testConnection: handleTestConnection } = useConnectionTest({
    canTest: !!connection.token,
    request: () => requestVercelUser(connection.token),
  });

  // Initialize on mount
  useEffect(() => {
    initializeVercelConnection();
  }, []);

  // Prepare stats for display
  const stats = useMemo(() => {
    if (!connection.stats) {
      return [];
    }

    return [
      {
        label: tr('Total Projects'),
        value: connection.stats.totalProjects || 0,
        icon: 'i-ph:folder',
      },
      {
        label: tr('Active Deployments'),
        value:
          connection.stats.projects?.filter((p: VercelProject) => (p.latestDeployments?.length || 0) > 0).length || 0,
        icon: 'i-ph:rocket-launch',
      },
    ];
  }, [connection.stats, tr]);

  // Prepare projects for resource list
  const projectResources = useMemo(() => {
    if (!connection.stats?.projects) {
      return [];
    }

    return connection.stats.projects.map((project: VercelProject) => {
      const latestDeploy = project.latestDeployments?.[0];
      return {
        id: project.id,
        name: project.name,
        description: project.framework || tr('Vercel Project'),
        status: latestDeploy?.state || 'unknown',
        statusVariant: (latestDeploy?.state === 'READY'
          ? 'success'
          : latestDeploy?.state === 'ERROR'
            ? 'danger'
            : 'default') as 'default' | 'success' | 'danger',
        url: latestDeploy?.url ? `https://${latestDeploy.url}` : undefined,
        updatedAt: project.createdAt ? new Date(project.createdAt).toISOString() : undefined,
        metadata: project,
      };
    });
  }, [connection.stats?.projects, tr]);

  // Define actions for projects
  const projectActions = useMemo(
    () => [
      {
        name: tr('View Project'),
        icon: 'i-ph:eye',
        permissionId: 'view_project',
        action: async (resource: (typeof projectResources)[0]) => {
          window.open(`https://vercel.com/dashboard/${resource.name}`, '_blank');
        },
      },
      {
        name: tr('View Live Site'),
        icon: 'i-ph:globe',
        permissionId: 'view_live_site',
        action: async (resource: (typeof projectResources)[0]) => {
          if (resource.url) {
            window.open(resource.url, '_blank');
          } else {
            toast.error(t('No live site URL available'));
          }
        },
      },
      {
        name: tr('Trigger Deployment'),
        icon: 'i-ph:rocket-launch',
        permissionId: 'trigger_deploy',
        action: async (resource: (typeof projectResources)[0]) => {
          if (!connection.token) {
            throw new Error(t('Not connected to Vercel'));
          }

          const response = await fetch('https://api.vercel.com/v13/deployments', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${connection.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              name: resource.name,
              target: 'production',
            }),
          });

          if (!response.ok) {
            throw new Error(t('Failed to trigger deployment'));
          }

          toast.success(t('Deployment triggered for {name}', { name: resource.name }));
          await handleRefreshStats();
        },
      },
    ],
    [connection.token, tr],
  );

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center justify-between"
      >
        <div>
          <h2 className="text-lg font-medium text-bolt-elements-textPrimary">{tr('Vercel Integration')}</h2>
        </div>
        <div className="flex items-center gap-2">
          <VercelLogo />
        </div>
      </motion.div>

      <p className="text-sm text-bolt-elements-textSecondary">
        {tr('Connect your Vercel account to deploy and manage your projects directly from bolt.diy')}
      </p>

      {/* Connection Card */}
      <ServiceConnectionCard
        serviceName="Vercel"
        serviceIcon={<VercelLogo />}
        user={
          connection.user
            ? {
                name: connection.user.name,
                email: connection.user.email,
                username: connection.user.username,
                avatar: connection.user.avatar,
              }
            : undefined
        }
        isConnected={!!connection.user}
        isConnecting={isConnecting}
        tokenValue={tokenInput}
        onTokenChange={setTokenInput}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onTestConnection={handleTestConnection}
        connectionTest={connectionTest}
        tokenPlaceholder={tr('Enter your Vercel Access Token')}
        description={tr('Generate a token from your Vercel account settings')}
      />

      {/* Stats Panel */}
      {connection.user && connection.stats && (
        <ServiceStatsPanel
          title={tr('Statistics')}
          stats={stats}
          lastUpdated={connection.stats.lastUpdated}
          isExpanded={isStatsExpanded}
          onToggle={() => setIsStatsExpanded(!isStatsExpanded)}
          isLoading={isLoadingStats}
        />
      )}

      {/* Projects List */}
      {connection.user && projectResources.length > 0 && (
        <ServiceResourceList
          title={tr('Projects')}
          resources={projectResources}
          actions={projectActions}
          isExpanded={isProjectsExpanded}
          onToggle={() => setIsProjectsExpanded(!isProjectsExpanded)}
          emptyMessage={tr('No projects found')}
          permissionEnabled={() => true}
        />
      )}

      {/* Empty State */}
      {connection.user && (!connection.stats || projectResources.length === 0) && !isLoadingStats && (
        <div className="text-center py-12">
          <div className="i-ph:folder-open w-12 h-12 mx-auto mb-4 text-bolt-elements-textTertiary" />
          <p className="text-bolt-elements-textSecondary">{tr('No projects found in your Vercel account')}</p>
          <Button variant="secondary" onClick={handleRefreshStats} className="mt-4">
            {tr('Refresh Stats')}
          </Button>
        </div>
      )}
    </div>
  );
}
