import { useStore } from '@nanostores/react';
import { motion } from 'framer-motion';
import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'react-toastify';
import { NetlifyLogo } from './components/NetlifyLogo';
import { ServiceConnectionCard } from '~/components/@settings/shared/ServiceConnectionCard';
import { ServiceResourceList } from '~/components/@settings/shared/ServiceResourceList';
import { ServiceStatsPanel } from '~/components/@settings/shared/ServiceStatsPanel';
import { Button } from '~/components/ui/Button';
import { useConnectionTest } from '~/lib/hooks/useConnectionTest';
import { t, useT } from '~/lib/i18n';
import { fetchNetlify } from '~/lib/services/netlifyApi';
import {
  netlifyConnection,
  updateNetlifyConnection,
  initializeNetlifyConnection,
  isConnecting as netlifyConnecting,
  isFetchingStats,
  fetchNetlifyStatsViaAPI,
} from '~/lib/stores/netlify';
import type { NetlifySite, NetlifyUser } from '~/types/netlify';

export default function NetlifyTab() {
  const tr = useT();
  const connection = useStore(netlifyConnection);
  const isConnecting = useStore(netlifyConnecting);
  const isLoadingStats = useStore(isFetchingStats);

  // Local state for UI
  const [isStatsExpanded, setIsStatsExpanded] = useState(true);
  const [isSitesExpanded, setIsSitesExpanded] = useState(true);
  const [tokenInput, setTokenInput] = useState('');

  // Service-specific connection logic
  const handleConnect = async (): Promise<void> => {
    if (!tokenInput.trim()) {
      toast.error(t('Please provide a valid Netlify token'));
      return;
    }

    try {
      // Test connection
      const response = await fetchNetlify(tokenInput, '/user');

      if (!response.ok) {
        throw new Error(t('Connection failed: {status}', { status: `${response.status} ${response.statusText}` }));
      }

      const userData = (await response.json()) as NetlifyUser;

      // Update connection
      updateNetlifyConnection({
        user: userData,
        token: tokenInput,
      });

      // Fetch stats
      await fetchNetlifyStatsViaAPI(tokenInput);

      toast.success(t('Connected to Netlify as {account}', { account: userData.email }));
      setTokenInput(''); // Clear input after successful connection
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('Failed to connect to Netlify');
      toast.error(errorMessage);
      throw error;
    }
  };

  const handleDisconnect = async (): Promise<void> => {
    updateNetlifyConnection({
      user: null,
      token: '',
      stats: undefined,
    });

    // Clear localStorage
    if (typeof window !== 'undefined') {
      localStorage.removeItem('netlify_connection');
    }

    toast.success(t('Disconnected from Netlify'));
  };

  const handleRefreshStats = async (): Promise<void> => {
    if (!connection.token) {
      throw new Error(t('No connection available'));
    }

    await fetchNetlifyStatsViaAPI(connection.token);
    toast.success(t('Netlify stats refreshed'));
  };

  const { testResult: connectionTest, testConnection: handleTestConnection } = useConnectionTest({
    canTest: !!connection.token,
    request: () => fetchNetlify(connection.token, '/user'),
  });

  // Initialize on mount
  useEffect(() => {
    initializeNetlifyConnection();
  }, []);

  // Prepare stats for display
  const stats = useMemo(() => {
    if (!connection.stats) {
      return [];
    }

    return [
      {
        label: tr('Total Sites'),
        value: connection.stats.totalSites || 0,
        icon: 'i-ph:globe',
      },
      {
        label: tr('Total Deploys'),
        value: connection.stats.totalDeploys || 0,
        icon: 'i-ph:rocket-launch',
      },
      {
        label: tr('Active Builds'),
        value: connection.stats.totalBuilds || 0,
        icon: 'i-ph:hammer',
      },
    ];
  }, [connection.stats, tr]);

  // Prepare sites for resource list
  const siteResources = useMemo(() => {
    if (!connection.stats?.sites) {
      return [];
    }

    return connection.stats.sites.map((site) => ({
      id: site.id,
      name: site.name,
      description: site.custom_domain || site.ssl_url || site.url,
      status: site.published_deploy?.state || site.state || 'unknown',
      statusVariant: (site.published_deploy?.state === 'ready' ? 'success' : 'default') as
        'default' | 'success' | 'warning' | 'danger',
      url: site.admin_url,
      updatedAt: site.updated_at,
      metadata: site,
    }));
  }, [connection.stats?.sites, tr]);

  // Define actions for sites
  const siteActions = useMemo(
    () => [
      {
        name: tr('View Site'),
        icon: 'i-ph:eye',
        permissionId: 'view_site',
        action: async (resource: (typeof siteResources)[0]) => {
          window.open(resource.url, '_blank');
        },
      },
      {
        name: tr('View Live Site'),
        icon: 'i-ph:globe',
        permissionId: 'view_live_site',
        action: async (resource: (typeof siteResources)[0]) => {
          const site = resource.metadata as NetlifySite;
          window.open(site.ssl_url || site.url, '_blank');
        },
      },
      {
        name: tr('Trigger Deploy'),
        icon: 'i-ph:rocket-launch',
        permissionId: 'trigger_deploy',
        action: async (resource: (typeof siteResources)[0]) => {
          if (!connection.token) {
            throw new Error(t('Not connected to Netlify'));
          }

          const response = await fetchNetlify(connection.token, '/sites/' + resource.id + '/builds', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          });

          if (!response.ok) {
            throw new Error(t('Failed to trigger deploy'));
          }

          toast.success(t('Deploy triggered for {name}', { name: resource.name }));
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
          <h2 className="text-lg font-medium text-bolt-elements-textPrimary">{tr('Netlify Integration')}</h2>
        </div>
        <div className="flex items-center gap-2">
          <NetlifyLogo />
        </div>
      </motion.div>

      <p className="text-sm text-bolt-elements-textSecondary">
        {tr('Connect your Netlify account to deploy and manage your sites directly from bolt.diy')}
      </p>

      {/* Connection Card */}
      <ServiceConnectionCard
        serviceName="Netlify"
        serviceIcon={<NetlifyLogo />}
        user={
          connection.user
            ? {
                name: connection.user.full_name,
                email: connection.user.email,
                avatar: connection.user.avatar_url,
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
        tokenPlaceholder={tr('Enter your Netlify Personal Access Token')}
        description={tr('Generate a token from your Netlify account settings')}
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

      {/* Sites List */}
      {connection.user && siteResources.length > 0 && (
        <ServiceResourceList
          title={tr('Sites')}
          resources={siteResources}
          actions={siteActions}
          isExpanded={isSitesExpanded}
          onToggle={() => setIsSitesExpanded(!isSitesExpanded)}
          emptyMessage={tr('No sites found')}
          permissionEnabled={() => true}
        />
      )}

      {/* Empty State */}
      {connection.user && (!connection.stats || siteResources.length === 0) && !isLoadingStats && (
        <div className="text-center py-12">
          <div className="i-ph:globe w-12 h-12 mx-auto mb-4 text-bolt-elements-textTertiary" />
          <p className="text-bolt-elements-textSecondary">{tr('No sites found in your Netlify account')}</p>
          <Button variant="secondary" onClick={handleRefreshStats} className="mt-4">
            {tr('Refresh Stats')}
          </Button>
        </div>
      )}
    </div>
  );
}
