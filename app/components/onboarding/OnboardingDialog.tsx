import Cookies from 'js-cookie';
import { useEffect, useState } from 'react';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { API_KEYS_UPDATED_EVENT, type ApiKeysUpdatedDetail } from '~/lib/api/apiKeys';
import { setSecureCookie } from '~/lib/api/secure-cookies';
import { t, useT } from '~/lib/i18n';
import type { MCPConfig } from '~/lib/services/mcpService';
import { useMCPStore } from '~/lib/stores/mcp';
import { DEFAULT_AVATARS, DEFAULT_AVATAR, updateProfile } from '~/lib/stores/profile';
import { providersStore, updateProviderSettings } from '~/lib/stores/settings';
import { setTheme, themeStore } from '~/lib/stores/theme';
import { DEFAULT_ACCENT_INTENSITY, MIN_ACCENT_INTENSITY, THEMES, type Theme } from '~/types/theme';
import { PROVIDER_LIST } from '~/utils/constants';

const EMPTY_MCP_CONFIG = { mcpServers: {} };

const SETUP_STEPS = [
  {
    title: 'Set up Bolt',
    description: 'Your name is optional. You can change your name and avatar later in Settings.',
  },
  {
    title: 'Connect an AI provider',
    description:
      'Select a provider and paste its API key. To do this later, enable the provider in Settings and add the key from the prompt box.',
  },
  {
    title: 'Configure MCP servers',
    description:
      'Add your MCP servers as JSON. To skip this step, keep the default configuration. You can add servers later in Settings.',
  },
  {
    title: 'Appearance',
    description: 'You can change these options later in Settings.',
  },
];

export default function OnboardingDialog({ onComplete }: { onComplete: () => void }) {
  const tr = useT();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string>(DEFAULT_AVATAR);
  const [providerName, setProviderName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [mcpText, setMcpText] = useState(JSON.stringify(EMPTY_MCP_CONFIG, null, 2));
  const [selectedTheme, setSelectedTheme] = useState<Theme>(() => themeStore.get());

  const [interfaceOptions, setInterfaceOptions] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('bolt_interface_options') || '{}');
      return {
        accentIntensity:
          typeof saved.accentIntensity === 'number'
            ? Math.max(MIN_ACCENT_INTENSITY, saved.accentIntensity)
            : DEFAULT_ACCENT_INTENSITY,
        cornerRadius: ['sharp', 'soft', 'round'].includes(saved.cornerRadius) ? saved.cornerRadius : 'soft',
        compactMode: Boolean(saved.compactMode),
        animatedTransitions: saved.animatedTransitions !== false,
      };
    } catch {
      return {
        accentIntensity: DEFAULT_ACCENT_INTENSITY,
        cornerRadius: 'soft',
        compactMode: false,
        animatedTransitions: true,
      };
    }
  });

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const initializeMcp = useMCPStore((store) => store.initialize);
  const updateMcpSettings = useMCPStore((store) => store.updateSettings);
  const mcpInitialized = useMCPStore((store) => store.isInitialized);

  useEffect(() => {
    if (!mcpInitialized) {
      void initializeMcp();
    }
  }, [mcpInitialized, initializeMcp]);

  const saveApiKey = () => {
    const current = Cookies.get('apiKeys');

    let keys: Record<string, string> = {};

    try {
      keys = current ? (JSON.parse(current) as Record<string, string>) : {};
    } catch {
      keys = {};
    }

    if (providerName && apiKey.trim()) {
      const apiKeys = { ...keys, [providerName]: apiKey.trim() };
      setSecureCookie('apiKeys', JSON.stringify(apiKeys), { expires: 365 });
      window.dispatchEvent(
        new CustomEvent<ApiKeysUpdatedDetail>(API_KEYS_UPDATED_EVENT, { detail: { apiKeys, providerName } }),
      );
    }

    /*
     * Onboarding is an explicit provider selection step. Start with every
     * provider disabled and enable only the selected provider when a key was
     * supplied. Users can enable additional providers later in Settings.
     */
    const currentProviders = providersStore.get();
    Object.keys(currentProviders).forEach((name) => {
      updateProviderSettings(name, { enabled: name === providerName && Boolean(apiKey.trim()) });
    });

    const providerSettings = providersStore.get();
    Cookies.set(
      'providers',
      JSON.stringify(
        Object.fromEntries(Object.entries(providerSettings).map(([name, provider]) => [name, provider.settings])),
      ),
    );
  };

  const next = async () => {
    setError('');

    if (step === 0 && name.trim()) {
      updateProfile({ username: name.trim(), avatar });
    } else if (step === 0) {
      updateProfile({ avatar });
    }

    if (step === 1) {
      saveApiKey();
    }

    if (step === 2) {
      try {
        const config = JSON.parse(mcpText) as MCPConfig;

        if (!config || typeof config.mcpServers !== 'object' || config.mcpServers === null) {
          throw new Error(t('Include an mcpServers object in the JSON.'));
        }

        setSaving(true);

        const currentSettings = useMCPStore.getState().settings;
        await updateMcpSettings({ ...currentSettings, mcpConfig: config });
      } catch (err) {
        setError(err instanceof Error ? err.message : t('Could not save MCP configuration.'));
        setSaving(false);

        return;
      }
      setSaving(false);
    }

    if (step === 3) {
      setTheme(selectedTheme);
      localStorage.setItem('bolt_interface_options', JSON.stringify(interfaceOptions));

      const root = document.documentElement;
      root.dataset.accentIntensity = String(interfaceOptions.accentIntensity);
      root.style.setProperty('--interface-accent-strength', `${interfaceOptions.accentIntensity}%`);
      root.dataset.cornerRadius = interfaceOptions.cornerRadius;
      root.dataset.compactMode = String(interfaceOptions.compactMode);
      root.dataset.animatedTransitions = String(interfaceOptions.animatedTransitions);
    }

    if (step >= 3) {
      onComplete();
    } else {
      setStep((current) => current + 1);
    }
  };

  return (
    <DialogRoot open>
      <Dialog
        backdropClassName="!bg-[#0d0e0f]/80 !backdrop-blur-md"
        className="cmd-accent-dark w-[min(560px,calc(100vw-2rem))] max-h-[90vh] overflow-y-auto !rounded-xl !border-[#2c3033] !bg-[#16181a] p-6 !text-[#f4f5f6]"
        showCloseButton={false}
      >
        <div className="mb-5">
          <div className="mb-2 text-xs font-medium text-[#9ba1a6]">
            {tr('Step {step} of {total}', { step: step + 1, total: SETUP_STEPS.length })}
          </div>
          <div className="mb-3 flex gap-1" aria-hidden="true">
            {SETUP_STEPS.map(({ title }, index) => (
              <span
                key={title}
                className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-accent-500' : 'bg-[#353a3e]'}`}
              />
            ))}
          </div>
          <DialogTitle className="text-xl font-semibold !text-[#f4f5f6]">{tr(SETUP_STEPS[step].title)}</DialogTitle>
          <DialogDescription className="mt-1 text-sm !text-[#9ba1a6]">
            {tr(SETUP_STEPS[step].description)}
          </DialogDescription>
        </div>

        {step === 0 && (
          <div className="space-y-3">
            <label className="block text-sm font-medium" htmlFor="onboarding-name">
              {tr('Name')}
            </label>
            <input
              id="onboarding-name"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full rounded-md border border-[#2c3033] bg-[#0f1112] px-3 py-2 text-sm text-[#f4f5f6] outline-none focus:border-accent-500"
            />
            <div>
              <span className="mb-2 block text-sm font-medium">{tr('Choose an avatar')}</span>
              <div className="flex flex-wrap items-center gap-3">
                {DEFAULT_AVATARS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={tr('Use {name} avatar', { name: preset.name })}
                    aria-pressed={avatar === preset.src}
                    onClick={() => setAvatar(preset.src)}
                    className={`h-14 w-14 overflow-hidden rounded-full border-2 ${avatar === preset.src ? 'border-accent-500 ring-2 ring-accent-500/40' : 'border-[#353a3e]'}`}
                  >
                    <img src={preset.src} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
                <label className="flex h-14 cursor-pointer items-center rounded-md border border-dashed border-[#353a3e] px-3 text-xs text-[#9ba1a6] hover:bg-[#2c3033]">
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];

                      if (!file) {
                        return;
                      }

                      if (!file.type.startsWith('image/')) {
                        setError(t('Choose an image file.'));
                        return;
                      }

                      if (file.size > 2 * 1024 * 1024) {
                        setError(t('Choose an image no larger than 2 MB.'));
                        return;
                      }

                      const reader = new FileReader();

                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          setAvatar(reader.result);
                          setError('');
                        } else {
                          setError(t('Could not read the image.'));
                        }
                      };
                      reader.onerror = () => setError(t('Could not read the image.'));
                      reader.readAsDataURL(file);
                      event.target.value = '';
                    }}
                  />
                  {tr('Upload image')}
                </label>
                {avatar.startsWith('data:image/') && (
                  <img
                    src={avatar}
                    alt={tr('Uploaded avatar preview')}
                    className="h-14 w-14 rounded-full border border-[#353a3e] object-cover"
                  />
                )}
              </div>
              {error && (
                <p role="alert" className="mt-2 text-xs text-red-500">
                  {error}
                </p>
              )}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <label className="block text-sm font-medium" htmlFor="onboarding-provider">
              {tr('AI provider')}
            </label>
            <select
              id="onboarding-provider"
              value={providerName}
              onChange={(event) => setProviderName(event.target.value)}
              className="w-full rounded-md border border-[#2c3033] bg-[#0f1112] px-3 py-2 text-sm text-[#f4f5f6]"
            >
              <option value="">{tr('None for now')}</option>
              {PROVIDER_LIST.map((provider) => (
                <option key={provider.name} value={provider.name}>
                  {provider.name}
                </option>
              ))}
            </select>
            <label className="block text-sm font-medium text-[#f4f5f6]" htmlFor="onboarding-api-key">
              {tr('API key')}
            </label>
            <input
              id="onboarding-api-key"
              type="password"
              autoComplete="new-password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              className="w-full rounded-md border border-[#2c3033] bg-[#0f1112] px-3 py-2 text-sm text-[#f4f5f6] outline-none focus:border-accent-500"
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <label className="block text-sm font-medium" htmlFor="onboarding-mcp">
              {tr('MCP configuration')}
            </label>
            <textarea
              id="onboarding-mcp"
              spellCheck={false}
              value={mcpText}
              onChange={(event) => setMcpText(event.target.value)}
              rows={9}
              className="w-full resize-y rounded-md border border-[#2c3033] bg-[#0f1112] px-3 py-2 font-mono text-xs text-[#f4f5f6] outline-none focus:border-accent-500"
            />
            {error && (
              <p role="alert" className="text-sm text-red-500">
                {error}
              </p>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="onboarding-theme">
                {tr('Color theme')}
              </label>
              <select
                id="onboarding-theme"
                value={selectedTheme}
                onChange={(event) => setSelectedTheme(event.target.value as Theme)}
                className="w-full rounded-md border border-[#2c3033] bg-[#0f1112] px-3 py-2 text-sm text-[#f4f5f6]"
              >
                {(['light', 'dark'] as const).map((mode) => (
                  <optgroup key={mode} label={mode === 'light' ? tr('Light themes') : tr('Dark themes')}>
                    {THEMES.filter((theme) => theme.mode === mode).map((theme) => (
                      <option key={theme.id} value={theme.id}>
                        {theme.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="rounded-md bg-[#1f2224] p-3">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {tr('Accent intensity')} <span className="text-[#9ba1a6]">({interfaceOptions.accentIntensity}%)</span>
                </span>
                <input
                  aria-label={tr('Accent intensity')}
                  type="range"
                  min={MIN_ACCENT_INTENSITY}
                  max="100"
                  value={interfaceOptions.accentIntensity}
                  onChange={(event) =>
                    setInterfaceOptions({ ...interfaceOptions, accentIntensity: Number(event.target.value) })
                  }
                  className="w-1/2 accent-accent-500"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-md bg-[#1f2224] p-3">
              <span className="text-sm">{tr('Corner radius')}</span>
              <div className="flex gap-1" role="group" aria-label={tr('Corner radius')}>
                {(['sharp', 'soft', 'round'] as const).map((radius) => (
                  <button
                    key={radius}
                    type="button"
                    aria-pressed={interfaceOptions.cornerRadius === radius}
                    onClick={() => setInterfaceOptions({ ...interfaceOptions, cornerRadius: radius })}
                    className={`appearance-none rounded-md px-2 py-1 text-xs capitalize ${interfaceOptions.cornerRadius === radius ? 'bg-accent-500 text-accent-on' : 'bg-[#2c3033] text-[#b5babe]'}`}
                  >
                    {tr(radius)}
                  </button>
                ))}
              </div>
            </div>

            {(
              [
                ['compactMode', 'Compact mode', 'Tighter spacing in lists'],
                ['animatedTransitions', 'Animated transitions', 'Animate theme changes'],
              ] as const
            ).map(([key, label, description]) => (
              <label
                key={key}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-md bg-[#1f2224] p-3"
              >
                <span>
                  <span className="block text-sm">{tr(label)}</span>
                  <span className="text-xs text-[#9ba1a6]">{tr(description)}</span>
                </span>
                <input
                  type="checkbox"
                  checked={interfaceOptions[key]}
                  onChange={(event) => setInterfaceOptions({ ...interfaceOptions, [key]: event.target.checked })}
                  className="h-4 w-4 accent-accent-500"
                />
              </label>
            ))}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <div className="flex gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((current) => current - 1)}
                className="appearance-none rounded-md border border-[#353a3e] bg-[#2c3033] px-4 py-2 text-sm text-[#eceeef] hover:bg-[#3a3f43] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
              >
                {tr('Back')}
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void next()}
              className="rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-accent-on hover:bg-accent-400 disabled:opacity-60"
            >
              {saving ? tr('Saving…') : step === 3 ? tr('Finish setup') : tr('Continue')}
            </button>
          </div>
        </div>
      </Dialog>
    </DialogRoot>
  );
}
