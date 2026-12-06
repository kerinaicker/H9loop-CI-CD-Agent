import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  FileCode2,
  FolderArchive,
  GitBranch,
  GitPullRequest,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  DEMO_SCENARIOS,
  OFFICIAL_VAT_FEATURE,
  WORKFLOW_STAGES,
  type DemoScenario,
  type OperationMode,
  type RunnerMode,
} from './data/scenarios';

interface LastRunRecord {
  run_id: string;
  command: string;
  zip_name: string;
  files_changed: string[];
  tests_before: { passed: number; failed: number; total: number; exit_code: number };
  tests_after: { passed: number; failed: number; total: number; exit_code: number };
  attempts_used: number;
  status: 'PASS' | 'NEEDS HUMAN';
  branch: string | null;
  work_dir?: string;
  artifact_zip?: string | null;
  artifact_sha256?: string | null;
  injection_warnings?: Array<{ file: string; line: number; snippet: string }>;
  skipped_secrets?: string[];
}

interface ServerStatus {
  pythonVersion: string;
  hasGenaiPkg: boolean;
  hasDotenvPkg: boolean;
  practiceZipExists: boolean;
  hasGeminiKeyInEnv: boolean;
  ciExists: boolean;
  deliverExists: boolean;
  lastRun: LastRunRecord | null;
  reportMd: string | null;
  outputZips: string[];
}

type NavSection = 'workspace' | 'scenarios' | 'cicd' | 'setup';

export default function App() {
  const [navSection, setNavSection] = useState<NavSection>('workspace');
  const [runnerMode, setRunnerMode] = useState<RunnerMode>('live');
  const [operation, setOperation] = useState<OperationMode>('check');
  const [zipSource, setZipSource] = useState<'practice' | 'upload'>('practice');
  const [uploadedFile, setUploadedFile] = useState<{ name: string; base64: string; size: number } | null>(null);
  const [featureRequest, setFeatureRequest] = useState<string>(OFFICIAL_VAT_FEATURE);
  const [bugDescription, setBugDescription] = useState<string>('');

  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState<boolean>(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Live execution state
  const [approvalOpen, setApprovalOpen] = useState<boolean>(false);
  const [approvalText, setApprovalText] = useState<string>('');
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [runningLive, setRunningLive] = useState<boolean>(false);
  const [liveLogs, setLiveLogs] = useState<string[]>([]);
  const [unitTestRunning, setUnitTestRunning] = useState<boolean>(false);
  const [unitTestOutput, setUnitTestOutput] = useState<string | null>(null);
  const [unitTestExit, setUnitTestExit] = useState<number | null>(null);

  // Demonstration walkthrough state
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('s1');
  const [demoStepIndex, setDemoStepIndex] = useState<number>(WORKFLOW_STAGES.length - 1);
  const [demoApprovalGiven, setDemoApprovalGiven] = useState<boolean>(false);

  const selectedScenario: DemoScenario = useMemo(
    () => DEMO_SCENARIOS.find((s) => s.id === selectedScenarioId) ?? DEMO_SCENARIOS[0],
    [selectedScenarioId]
  );

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetch('/api/status');
      if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
      const data: ServerStatus = await res.json();
      setServerStatus(data);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to reach backend server.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setLiveLogs((prev) => [
        ...prev,
        `Rejected '${file.name}': file size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds 20 MB limit.`,
      ]);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setUploadedFile({ name: file.name, base64, size: file.size });
      setZipSource('upload');
    };
    reader.readAsDataURL(file);
  };

  const handleRunUnitTests = async () => {
    setUnitTestRunning(true);
    setUnitTestOutput(null);
    try {
      const res = await fetch('/api/run-agent-tests', { method: 'POST' });
      const data = await res.json();
      setUnitTestExit(data.exitCode);
      setUnitTestOutput(data.output);
    } catch (err) {
      setUnitTestExit(1);
      setUnitTestOutput(err instanceof Error ? err.message : 'Failed to execute unit tests.');
    } finally {
      setUnitTestRunning(false);
    }
  };

  const openLiveApprovalGate = () => {
    setApprovalText('');
    setApprovalError(null);
    setApprovalOpen(true);
  };

  const handleConfirmLiveRun = async () => {
    if (approvalText.trim() !== 'yes') {
      setApprovalError('Approval not granted. You must type exactly "yes" (lowercase) to proceed.');
      return;
    }
    setApprovalOpen(false);
    setRunningLive(true);
    setLiveLogs([
      'Free tier: do not send confidential or client code.',
      `Submitting ${operation.toUpperCase()} request to local Python runner...`,
    ]);

    try {
      const res = await fetch('/api/run-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usePracticeZip: zipSource === 'practice',
          fileName: uploadedFile?.name,
          fileBase64: uploadedFile?.base64,
          humanApproval: approvalText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok && data.error) {
        setLiveLogs((prev) => [...prev, `Error: ${data.error}`]);
      } else {
        const lines = String(data.output || '')
          .split('\n')
          .map((l) => l.trimEnd())
          .filter(Boolean);
        setLiveLogs(lines);
        await fetchStatus();
      }
    } catch (err) {
      setLiveLogs((prev) => [
        ...prev,
        `Execution failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
      ]);
    } finally {
      setRunningLive(false);
    }
  };

  const loadScenarioInDemo = (scenario: DemoScenario) => {
    setRunnerMode('demo');
    setSelectedScenarioId(scenario.id);
    setOperation(scenario.operation);
    if (scenario.featureRequest) setFeatureRequest(scenario.featureRequest);
    setDemoStepIndex(WORKFLOW_STAGES.length - 1);
    setDemoApprovalGiven(scenario.approvalsRequired.length > 0);
    setNavSection('workspace');
  };

  const activeBefore =
    runnerMode === 'live'
      ? serverStatus?.lastRun?.tests_before ?? { passed: 0, failed: 0, total: 0, exit_code: 0 }
      : selectedScenario.testsBefore;

  const activeAfter =
    runnerMode === 'live'
      ? serverStatus?.lastRun?.tests_after ?? { passed: 0, failed: 0, total: 0, exit_code: 0 }
      : selectedScenario.testsAfter;

  const activeAfterExitCode =
    'exit_code' in activeAfter ? activeAfter.exit_code : activeAfter.exitCode;

  const activeStatus =
    runnerMode === 'live'
      ? serverStatus?.lastRun?.status ?? 'NOT RUN'
      : selectedScenario.status;

  const activeAttempts =
    runnerMode === 'live' ? serverStatus?.lastRun?.attempts_used ?? 0 : selectedScenario.attemptsUsed;

  const activeLogs =
    runnerMode === 'live'
      ? liveLogs.length > 0
        ? liveLogs
        : ['Ready. Click "Run Python CHECK" to execute agent.py check on the selected archive.']
      : selectedScenario.logs;

  const activeFilesChanged =
    runnerMode === 'live'
      ? (serverStatus?.lastRun?.files_changed ?? []).map((p) => ({
          path: p,
          reason: 'Modified during live run',
          isExistingTest: false,
        }))
      : selectedScenario.filesChanged;

  const featureTooLong = featureRequest.length > 500;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Navy Sidebar */}
      <aside className="w-full lg:w-64 bg-[#0B1426] text-slate-100 shrink-0 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="px-6 py-5 border-b border-slate-800/80">
            <div className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
              H9loop TriForge
            </div>
            <p className="text-xs text-slate-400 mt-1">H9loop CI/CD Agent Console</p>
          </div>

          <nav className="p-3 space-y-1" aria-label="Primary Navigation">
            <button
              type="button"
              onClick={() => setNavSection('workspace')}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                navSection === 'workspace'
                  ? 'bg-[#6D28D9] text-white'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Terminal className="w-4 h-4 shrink-0" />
                Agent Workspace
              </span>
              <ChevronRight className="w-4 h-4 opacity-60" />
            </button>

            <button
              type="button"
              onClick={() => setNavSection('scenarios')}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                navSection === 'scenarios'
                  ? 'bg-[#6D28D9] text-white'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                S1–S8 Checklist
              </span>
              <span className="text-xs font-mono tabular-nums opacity-75">8</span>
            </button>

            <button
              type="button"
              onClick={() => setNavSection('cicd')}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                navSection === 'cicd'
                  ? 'bg-[#6D28D9] text-white'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <GitBranch className="w-4 h-4 shrink-0" />
                GitHub CI / CD
              </span>
              <ChevronRight className="w-4 h-4 opacity-60" />
            </button>

            <button
              type="button"
              onClick={() => setNavSection('setup')}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                navSection === 'setup'
                  ? 'bg-[#6D28D9] text-white'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <FileCode2 className="w-4 h-4 shrink-0" />
                Windows CLI Setup
              </span>
              <ChevronRight className="w-4 h-4 opacity-60" />
            </button>
          </nav>
        </div>

        <div className="p-5 border-t border-slate-800/80 text-xs text-slate-400 space-y-2">
          <div className="font-medium text-slate-200">Runtime Environment</div>
          <div className="font-mono text-slate-300 tabular-nums">
            {statusLoading ? 'Checking...' : serverStatus?.pythonVersion ?? 'Python unavailable'}
          </div>
          <div>
            google-genai:{' '}
            <span className="text-slate-200 font-medium">
              {serverStatus?.hasGenaiPkg ? 'Installed' : 'Local Windows only'}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-800 text-amber-300/90 leading-relaxed">
            Free tier: do not send confidential or client code.
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base font-semibold text-slate-900 truncate">
              {navSection === 'workspace' && 'Agent Operations / Execution & Walkthrough'}
              {navSection === 'scenarios' && 'Acceptance Testing / Scenarios S1–S8'}
              {navSection === 'cicd' && 'GitHub Actions / CI & Delivery Pipeline'}
              {navSection === 'setup' && 'Local Execution / Windows & VS Code Guide'}
            </h1>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              {runnerMode === 'live'
                ? 'Actual Execution Mode (Local Python Runner)'
                : 'Demonstration Mode (Simulated Walkthrough)'}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/api/download/zip/practice_shopcart.zip"
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              practice_shopcart.zip
            </a>

            <button
              type="button"
              onClick={handleRunUnitTests}
              disabled={unitTestRunning}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {unitTestRunning ? 'Running 13 Tests...' : 'Run test_agent.py'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-6">
          {statusError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 flex items-center justify-between gap-4">
              <span>Backend connection error: {statusError}</span>
              <button
                type="button"
                onClick={fetchStatus}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Mode Clarity Banner */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900">
                {runnerMode === 'live'
                  ? 'Actual Execution Mode — Real Python Subprocess Runner'
                  : 'Demonstration Mode — Pre-Recorded Scenario Walkthrough'}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                {runnerMode === 'live'
                  ? 'Executes real `python3 agent.py check` and `tests/test_agent.py` on this server. Live `fix`, `feature`, `ci`, `ship`, and `release` require installing `google-genai` and `git` locally on Windows.'
                  : 'Displays documented S1–S8 walkthrough states for inspection. Simulated runs do not call Gemini or push to GitHub.'}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start md:self-center">
              <button
                type="button"
                onClick={() => setRunnerMode('live')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  runnerMode === 'live'
                    ? 'bg-[#0B1426] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Actual Execution
              </button>
              <button
                type="button"
                onClick={() => setRunnerMode('demo')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  runnerMode === 'demo'
                    ? 'bg-[#7C3AED] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Demonstration Mode
              </button>
            </div>
          </section>

          {/* Unit Test Result Panel if triggered */}
          {unitTestOutput !== null && (
            <section className="bg-[#0B1426] text-slate-100 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-sm font-semibold">
                  {unitTestExit === 0 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-400" />
                  )}
                  <span>
                    Real Subprocess Result: python3 -m unittest discover -s tests -v (Exit Code{' '}
                    <span className="font-mono tabular-nums">{unitTestExit}</span>)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setUnitTestOutput(null)}
                  className="text-xs text-slate-400 hover:text-white whitespace-nowrap"
                >
                  Dismiss
                </button>
              </div>
              <pre className="text-xs font-mono text-slate-300 overflow-x-auto max-h-56 leading-relaxed whitespace-pre-wrap">
                {unitTestOutput}
              </pre>
            </section>
          )}

          {navSection === 'workspace' && (
            <div className="space-y-6">
              {/* Configuration & Controls */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Inputs */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      01. Input Project & Operation
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Original ZIP files are never modified; extraction is confined to work/&lt;run_id&gt;/.
                    </p>
                  </div>

                  {/* ZIP Selection */}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Project Archive (max 20 MB, .zip only)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setZipSource('practice')}
                        className={`px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors flex items-center gap-2 ${
                          zipSource === 'practice'
                            ? 'border-[#7C3AED] bg-violet-50 text-[#6D28D9]'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <FolderArchive className="w-4 h-4 shrink-0" />
                        <span className="truncate">practice_shopcart.zip</span>
                      </button>

                      <label
                        className={`px-3 py-2.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors flex items-center gap-2 ${
                          zipSource === 'upload'
                            ? 'border-[#7C3AED] bg-violet-50 text-[#6D28D9]'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Upload className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {uploadedFile ? uploadedFile.name : 'Upload File'}
                        </span>
                        <input
                          type="file"
                          onChange={handleFileSelect}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Operation Selector */}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Agent Command
                    </label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['check', 'fix', 'feature'] as OperationMode[]).map((op) => (
                        <button
                          key={op}
                          type="button"
                          onClick={() => setOperation(op)}
                          className={`py-2 text-xs font-semibold rounded-md transition-colors uppercase whitespace-nowrap ${
                            operation === op
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {op}
                        </button>
                      ))}
                    </div>
                  </div>

                  {operation === 'fix' && (
                    <div className="space-y-1.5">
                      <label htmlFor="bug-input" className="block text-xs font-medium text-slate-700">
                        Optional Bug Description (--bug)
                      </label>
                      <input
                        id="bug-input"
                        type="text"
                        value={bugDescription}
                        onChange={(e) => setBugDescription(e.target.value)}
                        placeholder="Optional hint if all tests already pass..."
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                      />
                    </div>
                  )}

                  {operation === 'feature' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="feature-input" className="font-medium text-slate-700">
                          Feature Request
                        </label>
                        <span
                          className={`font-mono tabular-nums ${
                            featureTooLong ? 'text-red-600 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {featureRequest.length} / 500
                        </span>
                      </div>
                      <textarea
                        id="feature-input"
                        rows={3}
                        value={featureRequest}
                        onChange={(e) => setFeatureRequest(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                      />
                    </div>
                  )}

                  {/* Demonstration scenario picker when in demo mode */}
                  {runnerMode === 'demo' && (
                    <div className="space-y-1.5">
                      <label htmlFor="demo-select" className="block text-xs font-medium text-slate-700">
                        Demonstration Scenario (S1–S8)
                      </label>
                      <select
                        id="demo-select"
                        value={selectedScenarioId}
                        onChange={(e) => {
                          const found = DEMO_SCENARIOS.find((s) => s.id === e.target.value);
                          if (found) loadScenarioInDemo(found);
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                      >
                        {DEMO_SCENARIOS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code}: {s.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Primary Action */}
                  {runnerMode === 'live' ? (
                    operation === 'check' ? (
                      <button
                        type="button"
                        onClick={openLiveApprovalGate}
                        disabled={runningLive}
                        className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <Play className="w-4 h-4" />
                        {runningLive ? 'Executing Python CHECK...' : 'Run Live Python CHECK'}
                      </button>
                    ) : (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
                        <div className="text-xs font-semibold text-slate-900">
                          Local CLI Required for Live {operation.toUpperCase()}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          This container runs Python stdlib (`check` and `tests/test_agent.py`), while live Gemini editing requires `google-genai` and your `.env` key locally on Windows:
                        </p>
                        <pre className="text-[11px] font-mono bg-[#0B1426] text-slate-100 p-2.5 rounded-md overflow-x-auto">
                          {operation === 'fix'
                            ? `python agent.py fix ${zipSource === 'practice' ? 'practice_shopcart.zip' : uploadedFile?.name ?? 'project.zip'}${bugDescription ? ` --bug "${bugDescription}"` : ''}`
                            : `python agent.py feature ${zipSource === 'practice' ? 'practice_shopcart.zip' : uploadedFile?.name ?? 'project.zip'} "${featureRequest}"`}
                        </pre>
                        <button
                          type="button"
                          onClick={() => {
                            const match = operation === 'fix' ? DEMO_SCENARIOS[0] : DEMO_SCENARIOS[1];
                            loadScenarioInDemo(match);
                          }}
                          className="text-xs font-semibold text-[#6D28D9] hover:underline"
                        >
                          Inspect {operation.toUpperCase()} walkthrough in Demonstration Mode
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setDemoStepIndex((idx) => Math.max(0, idx - 1))
                        }
                        className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        Previous Stage
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDemoStepIndex((idx) =>
                            Math.min(WORKFLOW_STAGES.length - 1, idx + 1)
                          )
                        }
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg whitespace-nowrap"
                      >
                        Next Stage ({demoStepIndex + 1}/{WORKFLOW_STAGES.length})
                      </button>
                    </div>
                  )}
                </div>

                {/* Right Column: Metrics, Workflow Progress, Files Changed */}
                <div className="lg:col-span-7 space-y-6">
                  {/* KPI Summary Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <div className="text-xs text-slate-500">Baseline Tests</div>
                      <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                        {activeBefore.passed}/{activeBefore.total}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {activeBefore.failed} failed
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <div className="text-xs text-slate-500">Final Tests</div>
                      <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                        {activeAfter.passed}/{activeAfter.total}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        Exit code {activeAfterExitCode}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <div className="text-xs text-slate-500">Fix Retries</div>
                      <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                        {activeAttempts} / 2
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">Max 2 attempts</div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <div className="text-xs text-slate-500">Verification Status</div>
                      <div
                        className={`mt-1 text-base font-bold ${
                          activeStatus === 'PASS'
                            ? 'text-emerald-700'
                            : activeStatus === 'NEEDS HUMAN' || activeStatus === 'REJECTED'
                              ? 'text-red-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {activeStatus}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {runnerMode === 'live' ? 'Subprocess verified' : 'Walkthrough state'}
                      </div>
                    </div>
                  </div>

                  {/* Workflow Pipeline Stages */}
                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <h2 className="text-sm font-semibold text-slate-900">
                        02. Agent Workflow Progress
                      </h2>
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        {runnerMode === 'live'
                          ? serverStatus?.lastRun
                            ? `Run ${serverStatus.lastRun.run_id}`
                            : 'Awaiting run'
                          : `${selectedScenario.code} · Step ${demoStepIndex + 1}/${WORKFLOW_STAGES.length}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {WORKFLOW_STAGES.map((stage, idx) => {
                        const completed =
                          runnerMode === 'demo'
                            ? idx <= demoStepIndex
                            : Boolean(serverStatus?.lastRun) && idx <= 3;
                        return (
                          <div
                            key={stage.id}
                            className={`px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                              completed
                                ? 'border-violet-200 bg-violet-50/60 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-500'
                            }`}
                          >
                            <div className="font-semibold flex items-center justify-between gap-2">
                              <span>{stage.label}</span>
                              {completed && <CheckCircle2 className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              {stage.detail}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* Files Changed, Activity Logs, and Downloads */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">
                      03. Files Changed & Safety Guards
                    </h2>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {activeFilesChanged.length} / 5 max
                    </span>
                  </div>

                  {activeFilesChanged.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">
                      No project files modified in this run. Original ZIP integrity preserved.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {activeFilesChanged.map((f) => (
                        <li key={f.path} className="py-2.5 text-xs space-y-1">
                          <div className="font-mono font-medium text-slate-900 flex items-center justify-between gap-2">
                            <span>{f.path}</span>
                            {f.isExistingTest && (
                              <span className="text-[11px] font-sans text-amber-700 font-medium">
                                Existing test modified
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600">{f.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Human Checkpoints & Downloads */}
                  <div className="pt-4 border-t border-slate-100 space-y-3">
                    <div className="text-xs font-semibold text-slate-900">
                      Artifacts & Reports
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {runnerMode === 'live' ? (
                        <>
                          <a
                            href="/api/download/report"
                            className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap ${
                              serverStatus?.reportMd
                                ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                : 'border-slate-200 text-slate-400 pointer-events-none'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download report.md
                          </a>
                          {(serverStatus?.outputZips ?? []).map((z) => (
                            <a
                              key={z}
                              href={`/api/download/zip/${encodeURIComponent(z)}`}
                              className="px-3 py-2 text-xs font-medium rounded-lg border border-violet-200 bg-violet-50 text-[#6D28D9] hover:bg-violet-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              {z}
                            </a>
                          ))}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const blob = new Blob([selectedScenario.reportMarkdown], {
                              type: 'text/markdown',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `demo_${selectedScenario.code.toLowerCase()}_report.md`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Export Demo Report (.md)
                        </button>
                      )}
                    </div>

                    {runnerMode === 'demo' && (
                      <div className="text-xs text-slate-600 pt-1">
                        Human approval status:{' '}
                        <span className="font-semibold text-slate-900">
                          {demoApprovalGiven ? 'Approved ("yes")' : 'None required'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Activity Logs */}
                <div className="lg:col-span-7 bg-[#0B1426] text-slate-100 rounded-xl p-6 flex flex-col justify-between space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-sm font-semibold text-white">
                      04. Activity & Subprocess Logs
                    </h2>
                    <button
                      type="button"
                      onClick={fetchStatus}
                      className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refresh
                    </button>
                  </div>

                  <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 font-mono text-xs text-slate-200 space-y-1.5 max-h-64 overflow-y-auto leading-relaxed">
                    {activeLogs.map((line, i) => (
                      <div key={i} className="break-words">
                        <span className="text-slate-500 select-none mr-2 tabular-nums">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        {line}
                      </div>
                    ))}
                  </div>

                  {runnerMode === 'live' && serverStatus?.reportMd && (
                    <details className="text-xs text-slate-300">
                      <summary className="cursor-pointer font-medium text-violet-300 hover:text-violet-200">
                        View latest output/report.md
                      </summary>
                      <pre className="mt-2 p-3 bg-slate-950/70 border border-slate-800 rounded-lg overflow-x-auto max-h-48 whitespace-pre-wrap text-[11px]">
                        {serverStatus.reportMd}
                      </pre>
                    </details>
                  )}
                </div>
              </section>
            </div>
          )}

          {navSection === 'scenarios' && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Mandatory Acceptance Scenarios (S1–S8)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any scenario to inspect its exact workflow and expected output in Demonstration Mode.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-3 px-4 font-semibold">ID</th>
                      <th className="py-3 px-4 font-semibold">Scenario</th>
                      <th className="py-3 px-4 font-semibold">Command</th>
                      <th className="py-3 px-4 font-semibold">Expected Outcome</th>
                      <th className="py-3 px-4 font-semibold">Verification Evidence</th>
                      <th className="py-3 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {DEMO_SCENARIOS.map((sc) => (
                      <tr key={sc.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-mono font-semibold text-[#6D28D9] tabular-nums">
                          {sc.code}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-slate-900">{sc.title}</td>
                        <td className="py-3.5 px-4 font-mono text-slate-600 uppercase">
                          {sc.operation}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {sc.status} · {sc.testsAfter.passed}/{sc.testsAfter.total} tests
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 max-w-xs">
                          {sc.verificationNote}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => loadScenarioInDemo(sc)}
                            className="px-3 py-1.5 text-xs font-medium text-[#6D28D9] border border-violet-200 rounded-md hover:bg-violet-50 whitespace-nowrap"
                          >
                            Walkthrough
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {navSection === 'cicd' && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <GitBranch className="w-5 h-5 text-[#6D28D9]" />
                  <h2 className="text-base font-semibold text-slate-900">
                    GitHub Actions Workflow Status
                  </h2>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Workflows are generated in <code className="font-mono">REPO_DIR/.github/workflows/</code> only after typing exact <code className="font-mono">"yes"</code> to <code className="font-mono">python agent.py ci</code>. Existing workflow files are never overwritten.
                </p>

                <div className="divide-y divide-slate-100 text-xs">
                  <div className="py-3 flex items-center justify-between">
                    <span className="font-mono text-slate-800">.github/workflows/ci.yml</span>
                    <span className="font-medium text-slate-600">
                      {serverStatus?.ciExists ? 'Present in workspace' : 'Awaiting `python agent.py ci`'}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="font-mono text-slate-800">.github/workflows/deliver.yml</span>
                    <span className="font-medium text-slate-600">
                      {serverStatus?.deliverExists ? 'Present in workspace' : 'Awaiting `python agent.py ci`'}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-slate-700">Latest Verified Branch</span>
                    <span className="font-mono text-slate-600">
                      {serverStatus?.lastRun?.branch ?? 'None pushed yet'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <GitPullRequest className="w-5 h-5 text-[#6D28D9]" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Human-Gated Ship & Release Sequence
                  </h2>
                </div>
                <ol className="space-y-3 text-xs text-slate-600 list-decimal pl-4 leading-relaxed">
                  <li>
                    Run <code className="font-mono text-slate-900">python agent.py ci</code> and approve <code className="font-mono">"yes"</code> to generate <code className="font-mono">ci.yml</code> (actions/checkout@v4, setup-python@v5) and <code className="font-mono">deliver.yml</code>.
                  </li>
                  <li>
                    Run <code className="font-mono text-slate-900">python agent.py ship</code> to verify <code className="font-mono">output/last_run.json</code> <code className="font-mono">PASS</code> + artifact SHA-256, create <code className="font-mono">ai/&lt;fix|feature&gt;-&lt;yyyymmdd-hhmm&gt;</code>, and push.
                  </li>
                  <li>
                    Open the printed Pull Request URL, inspect the GitHub Actions CI run, and manually merge the PR into <code className="font-mono">main</code>.
                  </li>
                  <li>
                    Run <code className="font-mono text-slate-900">python agent.py release v0.1.0</code> and approve <code className="font-mono">"yes"</code> to tag <code className="font-mono">v0.1.0</code> and publish the GitHub Release ZIP.
                  </li>
                </ol>
              </div>
            </section>
          )}

          {navSection === 'setup' && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Windows VS Code & PowerShell Quickstart
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Run the full Python agent locally with Gemini API, Git, and GitHub Actions.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    1. Install & Configure (.env + REPO_DIR)
                  </div>
                  <pre className="bg-[#0B1426] text-slate-100 p-4 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env: set GEMINI_API_KEY and REPO_DIR`}
                  </pre>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    2. Run All Six Commands
                  </div>
                  <pre className="bg-[#0B1426] text-slate-100 p-4 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`python agent.py check practice_shopcart.zip
python agent.py fix practice_shopcart.zip
python agent.py feature output\\fixed_practice_shopcart.zip "${OFFICIAL_VAT_FEATURE}"
python agent.py ci
python agent.py ship
python agent.py release v0.1.0`}
                  </pre>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Human Approval Modal for Real Subprocess Execution */}
      {approvalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approval-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 id="approval-title" className="text-sm font-semibold text-slate-900">
                  Human Approval Required (Rule R8)
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  You are about to extract and execute code from{' '}
                  <span className="font-mono font-medium text-slate-900">
                    {zipSource === 'practice' ? 'practice_shopcart.zip' : uploadedFile?.name}
                  </span>{' '}
                  in <span className="font-mono">work/&lt;run_id&gt;/</span>. Note that the working directory is not an isolated execution sandbox.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="approval-input" className="block text-xs font-medium text-slate-700">
                Type literally <span className="font-mono font-semibold text-slate-900">yes</span> to approve:
              </label>
              <input
                id="approval-input"
                type="text"
                autoFocus
                value={approvalText}
                onChange={(e) => setApprovalText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmLiveRun();
                }}
                placeholder="yes"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
              {approvalError && (
                <p className="text-xs text-red-600 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  {approvalError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApprovalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmLiveRun}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg whitespace-nowrap"
              >
                Confirm & Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
