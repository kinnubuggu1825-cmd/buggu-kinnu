import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Save,
  Shield,
  Users,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { AdminConfig, GenerationJob, UserProfile } from '../types/studio';

export const AdminPanelView: React.FC = () => {
  const { user, isAdmin, providers, adminConfig, refreshProviders, setBannerMessage } = useStudio();

  const [section, setSection] = useState<'analytics' | 'users' | 'providers' | 'settings' | 'jobs'>('analytics');
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allJobs, setAllJobs] = useState<GenerationJob[]>([]);
  const [jobStatusFilter, setJobStatusFilter] = useState<'all' | 'failed' | 'completed' | 'processing'>('all');

  const [draftConfig, setDraftConfig] = useState<AdminConfig>(adminConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setDraftConfig(adminConfig);
  }, [adminConfig]);

  useEffect(() => {
    if (!isAdmin) return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(50)),
      (snap) => {
        setAllUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubJobs = onSnapshot(
      query(collection(db, 'generationJobs'), limit(50)),
      (snap) => {
        setAllJobs(snap.docs.map((d) => d.data() as GenerationJob));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'generationJobs')
    );

    return () => {
      unsubUsers();
      unsubJobs();
    };
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto bg-[#111218] border border-zinc-800 rounded-xl p-8 text-center space-y-2">
        <Shield className="w-8 h-8 text-zinc-500 mx-auto" />
        <h1 className="text-base font-semibold text-zinc-200">Administrator Access Required</h1>
        <p className="text-xs text-zinc-400">
          Only verified studio administrators can view analytics, user limits, and provider configurations.
        </p>
      </div>
    );
  }

  const failedJobs = allJobs.filter((j) => j.status === 'failed');
  const completedJobs = allJobs.filter((j) => j.status === 'completed');
  const totalCreditsPool = allUsers.reduce((acc, u) => acc + (u.credits || 0), 0);

  const handleSaveAdminConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingConfig(true);
    try {
      await setDoc(doc(db, 'adminConfig', 'global'), {
        id: 'global',
        defaultVideoDuration: Math.max(3, Math.min(20, Math.round(draftConfig.defaultVideoDuration))),
        maxSceneDuration: Math.max(3, Math.min(20, Math.round(draftConfig.maxSceneDuration))),
        defaultProvider: draftConfig.defaultProvider || 'gemini-omni',
        videoCostPerGen: Math.max(0, Math.round(draftConfig.videoCostPerGen)),
        imageCostPerGen: Math.max(0, Math.round(draftConfig.imageCostPerGen)),
        audioCostPerGen: Math.max(0, Math.round(draftConfig.audioCostPerGen)),
        musicCostPerGen: Math.max(0, Math.round(draftConfig.musicCostPerGen)),
        storyCostPerGen: Math.max(0, Math.round(draftConfig.storyCostPerGen)),
        starterCredits: Math.max(0, Math.round(draftConfig.starterCredits)),
        proCredits: Math.max(0, Math.round(draftConfig.proCredits)),
        studioCredits: Math.max(0, Math.round(draftConfig.studioCredits)),
        maintenanceMode: Boolean(draftConfig.maintenanceMode),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      setBannerMessage({ type: 'success', text: 'Global studio settings and plans updated.' });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'adminConfig/global');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleUpdateUser = async (targetUser: UserProfile, patch: Partial<UserProfile>) => {
    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      setBannerMessage({ type: 'success', text: `Updated account for ${targetUser.displayName}.` });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
    }
  };

  const visibleJobs =
    jobStatusFilter === 'all' ? allJobs : allJobs.filter((j) => j.status === jobStatusFilter);

  return (
    <div className="max-w-[1440px] mx-auto space-y-6">
      {/* Admin Header & Sub-navigation */}
      <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-display font-bold text-white">Admin Control Panel</h1>
          <p className="text-xs text-zinc-400">
            Manage creators, credit allowances, AI providers, generation limits, and job telemetry.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 bg-[#09090d] rounded-lg border border-zinc-800">
          {(
            [
              ['analytics', 'Analytics'],
              ['users', 'Users & Credits'],
              ['providers', 'AI Providers'],
              ['settings', 'Plans & Settings'],
              ['jobs', 'Jobs & Errors'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                section === id ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Analytics Section */}
      {section === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-1">
              <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-400" />
                Registered Creators
              </span>
              <p className="text-2xl font-display font-bold text-white tabular-nums">
                {allUsers.length}
              </p>
            </div>
            <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-1">
              <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                Completed Generations
              </span>
              <p className="text-2xl font-display font-bold text-white tabular-nums">
                {completedJobs.length}
              </p>
            </div>
            <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-1">
              <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                API / Job Errors
              </span>
              <p className="text-2xl font-display font-bold text-white tabular-nums">
                {failedJobs.length}
              </p>
            </div>
            <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-1">
              <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-blue-400" />
                Total Credits in Circulation
              </span>
              <p className="text-2xl font-display font-bold text-white tabular-nums">
                {totalCreditsPool}
              </p>
            </div>
          </div>

          <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-zinc-100">Active Provider Summary</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {providers.map((p) => (
                <div key={p.id} className="bg-[#09090d] border border-zinc-800 rounded-lg p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-100">{p.name}</span>
                    <span className={p.configured ? 'text-emerald-400' : 'text-amber-400'}>
                      {p.configured ? 'Configured' : 'Secret Missing'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-500">{p.model}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Users & Credits Management */}
      {section === 'users' && (
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-zinc-800/80">
            <h2 className="text-sm font-semibold text-zinc-100">User Accounts, Plans &amp; Credits</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#09090d] text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-3 px-4 font-medium">User</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Plan</th>
                  <th className="py-3 px-4 font-medium text-right">Credits</th>
                  <th className="py-3 px-4 font-medium text-right">Daily Limit</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {allUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-zinc-900/40">
                    <td className="py-3 px-4">
                      <p className="font-medium text-zinc-100">{u.displayName}</p>
                      <p className="text-[11px] text-zinc-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleUpdateUser(u, { role: e.target.value as 'creator' | 'admin' })
                        }
                        className="bg-[#09090d] border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-200"
                      >
                        <option value="creator">creator</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.plan}
                        onChange={(e) =>
                          handleUpdateUser(u, {
                            plan: e.target.value as 'starter' | 'pro' | 'studio',
                          })
                        }
                        className="bg-[#09090d] border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-200"
                      >
                        <option value="starter">starter</option>
                        <option value="pro">pro</option>
                        <option value="studio">studio</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-indigo-300">
                      {u.credits}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-300">
                      {u.dailyLimit}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          u.status === 'active' ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleUpdateUser(u, { credits: (u.credits || 0) + 500 })}
                        className="px-2.5 py-1 rounded bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30"
                      >
                        +500 Credits
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateUser(u, {
                            status: u.status === 'active' ? 'suspended' : 'active',
                          })
                        }
                        className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                      >
                        {u.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AI Providers & Server Secret Status */}
      {section === 'providers' && (
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-zinc-800/80">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Provider-Independent AI Model Registry
              </h2>
              <p className="text-xs text-zinc-400">
                Provider credentials are stored strictly server-side in Settings &gt; Secrets and never exposed to browsers.
              </p>
            </div>
            <button
              type="button"
              onClick={refreshProviders}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
            >
              Refresh Status
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {providers.map((p) => (
              <div
                key={p.id}
                className="bg-[#09090d] border border-zinc-800 rounded-xl p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">{p.name}</h3>
                    <p className="text-[11px] font-mono text-zinc-500">
                      {p.category} · {p.model}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium flex items-center gap-1 ${
                      p.configured ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {p.configured ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Server Key Active
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Set {p.envVarName}
                      </>
                    )}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">{p.description}</p>
                <div className="text-[11px] text-zinc-500 font-mono">
                  Env Var: {p.envVarName}
                  {p.maxSceneDurationSec > 0 ? ` · Max ${p.maxSceneDurationSec}s` : ''}
                  {p.requiresPaidKey ? ' · Paid-tier key required' : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Generation Settings & Subscription Plans */}
      {section === 'settings' && (
        <form
          onSubmit={handleSaveAdminConfig}
          className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-5"
        >
          <h2 className="text-sm font-semibold text-zinc-100 pb-3 border-b border-zinc-800/80">
            Global Generation Defaults, Credit Pricing &amp; Subscription Plans
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Default Video Duration (s)</label>
              <input
                type="number"
                min={3}
                max={20}
                value={draftConfig.defaultVideoDuration}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, defaultVideoDuration: Number(e.target.value) })
                }
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Max Scene Duration (s)</label>
              <input
                type="number"
                min={3}
                max={20}
                value={draftConfig.maxSceneDuration}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, maxSceneDuration: Number(e.target.value) })
                }
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Default Video Provider</label>
              <select
                value={draftConfig.defaultProvider}
                onChange={(e) => setDraftConfig({ ...draftConfig, defaultProvider: e.target.value })}
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
              >
                <option value="gemini-omni">gemini-omni</option>
                <option value="runway-gen">runway-gen</option>
                <option value="kling-pro">kling-pro</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {(
              [
                ['videoCostPerGen', 'Video Cost (cr)'],
                ['imageCostPerGen', 'Image Cost (cr)'],
                ['audioCostPerGen', 'Voice Cost (cr)'],
                ['musicCostPerGen', 'Music/SFX (cr)'],
                ['storyCostPerGen', 'Story Cost (cr)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <label className="text-[11px] text-zinc-400">{label}</label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={draftConfig[key]}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, [key]: Number(e.target.value) })
                  }
                  className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-zinc-800/80">
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Starter Plan Allowance (cr)</label>
              <input
                type="number"
                value={draftConfig.starterCredits}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, starterCredits: Number(e.target.value) })
                }
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Pro Plan Allowance (cr)</label>
              <input
                type="number"
                value={draftConfig.proCredits}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, proCredits: Number(e.target.value) })
                }
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Studio Plan Allowance (cr)</label>
              <input
                type="number"
                value={draftConfig.studioCredits}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, studioCredits: Number(e.target.value) })
                }
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={draftConfig.maintenanceMode}
              onChange={(e) =>
                setDraftConfig({ ...draftConfig, maintenanceMode: e.target.checked })
              }
              className="accent-indigo-500"
            />
            Pause non-admin AI generation requests (Maintenance Mode)
          </label>

          <button
            type="submit"
            disabled={savingConfig}
            className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 flex items-center gap-2"
          >
            <Save className="w-3.5 h-3.5" />
            {savingConfig ? 'Saving...' : 'Save Global Settings'}
          </button>
        </form>
      )}

      {/* Jobs & Error Monitor */}
      {section === 'jobs' && (
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-zinc-100">Generation Jobs &amp; API Errors</h2>
            <div className="flex gap-1 p-1 bg-[#09090d] rounded-lg border border-zinc-800">
              {(['all', 'failed', 'completed', 'processing'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setJobStatusFilter(st)}
                  className={`px-2.5 py-1 rounded text-xs capitalize ${
                    jobStatusFilter === st
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#09090d] text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Model</th>
                  <th className="py-3 px-4 font-medium">Prompt</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Cost</th>
                  <th className="py-3 px-4 font-medium">Error Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {visibleJobs.slice(0, 50).map((j) => (
                  <tr key={j.id} className="hover:bg-zinc-900/40">
                    <td className="py-2.5 px-4 font-mono uppercase text-zinc-300">{j.type}</td>
                    <td className="py-2.5 px-4 font-mono text-zinc-400">{j.model}</td>
                    <td className="py-2.5 px-4 max-w-xs truncate text-zinc-200">{j.prompt}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={
                          j.status === 'completed'
                            ? 'text-emerald-400'
                            : j.status === 'failed'
                            ? 'text-rose-400'
                            : 'text-indigo-400'
                        }
                      >
                        {j.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-300">
                      {j.creditCost}
                    </td>
                    <td className="py-2.5 px-4 max-w-sm truncate text-rose-300">
                      {j.errorMessage || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
