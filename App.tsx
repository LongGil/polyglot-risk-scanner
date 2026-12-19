import React, { useState, useRef, useEffect } from 'react';
import Header from './components/Header';
import TopBanner from './components/TopBanner';
import InputSection from './components/InputSection';
import Button from './components/Button';
import ResultsTable from './components/ResultsTable';
import { MOCK_INITIAL_TEXT, TARGET_LANGUAGES } from './constants';
import { InputMode, ProcessedEntry, ParseResult } from './types';
import { parseCustomTxt, serializeToTxt } from './services/parser';
import { translateBatch } from './services/translator';
import { scanForRisks, generateCsvReport } from './services/scanner';
import { Play, Download, RefreshCw, FileDown } from 'lucide-react';
// @ts-ignore
import JSZip from 'jszip';
import DebugConsole from './components/DebugConsole';
import SettingsDialog from './components/SettingsDialog';

const App: React.FC = () => {
  // State
  const [inputMode, setInputMode] = useState<InputMode>('text');
  const [rawText, setRawText] = useState<string>(MOCK_INITIAL_TEXT);
  const [fileName, setFileName] = useState<string | null>(null);

  const [targetLang, setTargetLang] = useState<string>('vi-VN');
  const [selectionMode, setSelectionMode] = useState<'single' | 'all' | 'custom'>('custom');
  const [selectedLangs, setSelectedLangs] = useState<Set<string>>(new Set(['vi-VN']));
  const [isLangPanelOpen, setIsLangPanelOpen] = useState(false);
  const langPanelRef = useRef<HTMLDivElement>(null);

  // Close panel when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (langPanelRef.current && !langPanelRef.current.contains(e.target as Node)) {
        setIsLangPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch sponsors list
  const [sponsors, setSponsors] = useState<Array<{ name: string; logoUrl: string; website: string }>>([]);
  useEffect(() => {
    fetch('/sponsors.json')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setSponsors(data);
      })
      .catch(err => console.log("No sponsors.json found or invalid format", err));
  }, []);

  const toggleLang = (code: string) => {
    setSelectedLangs(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const selectAllLangs = () => setSelectedLangs(new Set(TARGET_LANGUAGES.map(l => l.code)));
  const deselectAllLangs = () => setSelectedLangs(new Set());

  // Compute which languages to process
  const getLanguagesToProcess = () => {
    if (selectionMode === 'all') return TARGET_LANGUAGES;
    if (selectionMode === 'custom') return TARGET_LANGUAGES.filter(l => selectedLangs.has(l.code));
    return TARGET_LANGUAGES.filter(l => l.code === targetLang);
  };

  const isMultiLang = selectionMode === 'all' || (selectionMode === 'custom' && selectedLangs.size > 1);
  const [provider, setProvider] = useState<string>('longgilstudio');
  const [lmStudioUrl, setLmStudioUrl] = useState<string>('http://localhost:1234/v1');
  const [cfGatewayUrl, setCfGatewayUrl] = useState<string>(''); // Empty = use server .env default
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const setApiKey = (val: string) => {
    setApiKeys(prev => ({ ...prev, [provider]: val }));
  };
  const apiKey = apiKeys[provider] || '';
  const [context, setContext] = useState<string>('');
  const [batchSize, setBatchSize] = useState<number>(50);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [results, setResults] = useState<ProcessedEntry[]>([]);
  const [originalMetadata, setOriginalMetadata] = useState<ParseResult['metadata'] | null>(null);

  const handleProcess = async () => {
    if (!rawText.trim()) return;

    setIsProcessing(true);
    setResults([]);

    try {
      // 1. Parse
      const { entries, metadata } = parseCustomTxt(rawText);
      setOriginalMetadata(metadata);

      const allResults: ProcessedEntry[] = [];
      const languagesToProcess = getLanguagesToProcess();

      if (languagesToProcess.length === 0) {
        alert('Please select at least one target language.');
        setIsProcessing(false);
        return;
      }

      // Prepare batch data (extract all original values once)
      const textsToTranslate = entries.map(entry => entry.originalValue);
      console.log(`[Frontend] Sending ${textsToTranslate.length} texts to translate. First 5:`, textsToTranslate.slice(0, 5));

      // 2. Pre-populate UI with pending states
      const initialPendingResults: ProcessedEntry[] = [];
      languagesToProcess.forEach(lang => {
        entries.forEach(entry => {
          initialPendingResults.push({
            ...entry,
            id: `${entry.id}-${lang.code}`,
            translatedValue: '...',
            risks: [],
            languageCode: lang.code,
            isPending: true
          });
        });
      });
      setResults(initialPendingResults);

      // 3. Translate & Scan (Batch mode with Chunking)
      for (const lang of languagesToProcess) {
        try {
          // Determine chunk size (0 means all)
          const chunkSize = batchSize === 0 ? textsToTranslate.length : batchSize;

          for (let i = 0; i < textsToTranslate.length; i += chunkSize) {
            const chunk = textsToTranslate.slice(i, i + chunkSize);
            console.log(`[Frontend] Processing chunk ${Math.ceil(i / chunkSize) + 1} (${chunk.length} items) for ${lang.code}`);

              const chunkTranslated = await translateBatch(
                chunk,
                lang.code,
                provider,
                provider === 'lmstudio' ? lmStudioUrl : provider === 'gptoss' && cfGatewayUrl.trim() ? cfGatewayUrl.trim() : undefined,
                context,
                apiKeys[provider] || undefined
              );

            // Dịch xong chunk nào, xử lý và cập nhật ngay vào UI
            const chunkResults = entries.slice(i, i + chunkSize).map((entry, chunkIndex) => {
              const translated = chunkTranslated[chunkIndex];
              if (translated === undefined) {
                console.warn(`[Warning] No translation returned for index ${i + chunkIndex}: "${entry.originalValue}"`);
              }
              const safeTranslated = translated ?? '';
              const risks = scanForRisks(entry.originalValue, safeTranslated, lang.code);
              return {
                ...entry,
                id: `${entry.id}-${lang.code}`, // Unique ID for React Key
                translatedValue: safeTranslated,
                risks,
                languageCode: lang.code,
                isPending: false
              };
            });

            // Cập nhật state list hiện tại, thay thế các item pending bằng item đã xong
            setResults(prev => {
              const newResults = [...prev];
              chunkResults.forEach(completedItem => {
                const idx = newResults.findIndex(r => r.id === completedItem.id);
                if (idx !== -1) newResults[idx] = completedItem;
              });
              return newResults;
            });
          }

        } catch (langError) {
          console.error(`Error processing language ${lang.code}`, langError);
          // Continue with other languages even if one fails
        }
      }

    } catch (error) {
      console.error("Processing failed", error);
      alert("An error occurred during processing.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadTxt = async () => {
    if (!results.length || !originalMetadata) return;

    if (isMultiLang) {
      // Batch Download (ZIP)
      try {
        const zip = new JSZip();

        // Group by language
        const byLang = results.reduce((acc, curr) => {
          (acc[curr.languageCode] = acc[curr.languageCode] || []).push(curr);
          return acc;
        }, {} as Record<string, ProcessedEntry[]>);

        // Fix: Use Object.keys to avoid type inference issues with Object.entries returning unknown/{}
        for (const code of Object.keys(byLang)) {
          const entries = byLang[code];
          const content = serializeToTxt(entries, code, originalMetadata);
          zip.file(`localized_${code}.txt`, content);
        }

        const blob = await zip.generateAsync({ type: "blob" });
        const url = URL.createObjectURL(blob);
        triggerDownload(url, 'localized_batch.zip');

      } catch (e) {
        console.error("Zip generation failed", e);
        alert("Failed to generate ZIP file.");
      }
    } else {
      // Single File Download
      const langCode = results[0]?.languageCode || targetLang;
      const content = serializeToTxt(results, langCode, originalMetadata);
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      triggerDownload(url, `localized_${langCode}.txt`);
    }
  };

  const handleDownloadCsv = () => {
    if (!results.length) return;
    const content = generateCsvReport(results);
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `risk_report_${isMultiLang ? 'batch' : targetLang}.csv`);
  };

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans pb-20">
      <TopBanner />
      <Header onOpenSettings={() => setIsSettingsOpen(true)} />

      <main className="max-w-7xl mx-auto px-4 pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

          {/* Left Column: Configuration & Input */}
          <div className="lg:col-span-4 space-y-6">

            {/* Config Card */}
            <div className="bg-slate-900 rounded-xl border border-slate-800 p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <span className="w-1 h-6 bg-accent-500 rounded-full"></span>
                Configuration
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-400 mb-1.5">Target Language</label>

                  {/* Single language dropdown - REMOVED */}

                  {/* Custom checkbox list - ALWAYS VISIBLE */}
                  <div ref={langPanelRef}>
                    {/* Summary bar */}
                    <div
                      className="w-full bg-slate-800 border border-slate-700 text-white text-sm rounded-lg p-2.5 cursor-pointer flex items-center justify-between hover:border-slate-600 transition-colors"
                      onClick={() => setIsLangPanelOpen(!isLangPanelOpen)}
                    >
                      <span className={selectedLangs.size === 0 ? 'text-slate-500' : ''}>
                        {selectedLangs.size === 0
                          ? 'Select languages...'
                          : `${selectedLangs.size} language${selectedLangs.size > 1 ? 's' : ''} selected`}
                      </span>
                      <svg className={`fill-current h-4 w-4 text-slate-400 transition-transform ${isLangPanelOpen ? 'rotate-180' : ''}`} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" /></svg>
                    </div>

                    {/* Dropdown checkbox panel */}
                    {isLangPanelOpen && (
                      <div className="mt-1 bg-slate-800 border border-slate-700 rounded-lg shadow-xl overflow-hidden z-50">
                        {/* Select/Deselect all */}
                        <div className="flex items-center justify-between px-3 py-2 bg-slate-750 border-b border-slate-700">
                          <span className="text-xs text-slate-400 font-medium">Quick Actions</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={selectAllLangs}
                              className="text-xs text-accent-400 hover:text-accent-300 transition-colors font-medium"
                            >
                              Select All
                            </button>
                            <span className="text-slate-600">|</span>
                            <button
                              type="button"
                              onClick={deselectAllLangs}
                              className="text-xs text-slate-500 hover:text-slate-300 transition-colors font-medium"
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        {/* Language list */}
                        <div className="max-h-60 overflow-y-auto custom-scrollbar">
                          {TARGET_LANGUAGES.map((lang) => (
                            <label
                              key={lang.code}
                              className="flex items-center gap-3 px-3 py-2 hover:bg-slate-700/50 cursor-pointer transition-colors group"
                            >
                              <input
                                type="checkbox"
                                checked={selectedLangs.has(lang.code)}
                                onChange={() => toggleLang(lang.code)}
                                className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-accent-500 focus:ring-accent-500 focus:ring-offset-0 cursor-pointer"
                              />
                              <span className="text-sm text-slate-300 group-hover:text-white transition-colors">
                                {lang.label}
                                <span className="text-slate-500 ml-1">[{lang.code}]</span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Selected tags */}
                    {selectedLangs.size > 0 && !isLangPanelOpen && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {Array.from(selectedLangs).map(code => {
                          const lang = TARGET_LANGUAGES.find(l => l.code === code);
                          return (
                            <span
                              key={code}
                              className="inline-flex items-center gap-1 bg-accent-500/15 text-accent-400 text-xs px-2 py-0.5 rounded-md border border-accent-500/25"
                            >
                              {lang?.label || code}
                              <button
                                type="button"
                                onClick={() => toggleLang(code as string)}
                                className="hover:text-white transition-colors ml-0.5"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>


                  {/* All languages info - REMOVED */}

                  {selectedLangs.size > 0 && (
                    <p className="text-xs text-accent-400 mt-2">
                      * Will translate to {selectedLangs.size} selected language{selectedLangs.size > 1 ? 's' : ''}.
                    </p>
                  )}
                </div>

              </div>
            </div>

            {/* Input Card */}
            <div className="bg-slate-900 rounded-xl border border-slate-800 p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <span className="w-1 h-6 bg-accent-500 rounded-full"></span>
                Source Input
              </h2>
              <InputSection
                inputMode={inputMode}
                setInputMode={setInputMode}
                rawText={rawText}
                setRawText={setRawText}
                fileName={fileName}
                setFileName={setFileName}
              />

              <div className="mt-6 border-t border-slate-800 pt-6">
                <label className="block text-sm font-medium text-slate-300 mb-1.5 flex items-center gap-2">
                  <span className="w-1 h-4 bg-slate-500 rounded-full"></span>
                  Translation Context <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <textarea
                  value={context}
                  onChange={(e) => setContext(e.target.value)}
                  placeholder="e.g. 'This text is for a button in a game menu' or 'Marketing slogan for a racing game'"
                  className="w-full bg-slate-800 border border-slate-700 text-white text-sm rounded-xl focus:ring-accent-500 focus:border-accent-500 block p-3 h-24 resize-none shadow-sm transition-all"
                />
                <p className="text-xs text-slate-500 mt-1.5">
                  Provide context to guide the AI translator (supported by OpenAI & LM Studio).
                </p>
              </div>

              <div className="mt-6">
                <Button
                  onClick={handleProcess}
                  isLoading={isProcessing}
                  className="w-full h-12 text-base shadow-accent-500/20"
                  icon={<Play className="fill-current" />}
                  disabled={!rawText.trim()}
                >
                  {isProcessing ? 'Processing Translation...' : 'Process Localization'}
                </Button>
              </div>
            </div>

            {/* Stats / Info */}
            {results.length > 0 && (
              <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-xl border border-slate-700 p-6">
                <h3 className="text-slate-400 text-sm font-medium uppercase tracking-wider mb-3">Quick Stats</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-950/50 p-3 rounded border border-slate-800">
                    <div className="text-2xl font-bold text-white">{results.length}</div>
                    <div className="text-xs text-slate-500">Total Strings Processed</div>
                  </div>
                  <div className="bg-slate-950/50 p-3 rounded border border-slate-800">
                    <div className="text-2xl font-bold text-red-400">{results.filter(r => r.risks.length > 0).length}</div>
                    <div className="text-xs text-slate-500">Total Risks Detected</div>
                  </div>
                </div>
              </div>
            )}

            {/* Sponsors Section */}
            <div className="bg-slate-900 rounded-xl border border-slate-800 p-6 shadow-sm">
              <h3 className="text-slate-400 text-sm font-medium uppercase tracking-wider mb-4 flex items-center gap-2">
                <span className="text-pink-500">💖</span> Supported By
              </h3>
              {sponsors.length > 0 && (
                <div className="mb-6 flex flex-wrap gap-4 items-center justify-center">
                  {sponsors.map((sponsor, idx) => (
                    <a 
                      key={idx} 
                      href={sponsor.website} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="block p-2 bg-slate-800/50 hover:bg-slate-800 rounded border border-slate-700 hover:border-pink-500/50 transition-all group"
                      title={sponsor.name}
                    >
                      <img 
                        src={sponsor.logoUrl} 
                        alt={sponsor.name} 
                        className="h-8 max-w-[120px] object-contain opacity-80 group-hover:opacity-100 transition-opacity" 
                      />
                    </a>
                  ))}
                </div>
              )}

              <div className="flex flex-col items-center justify-center py-6 text-center border-2 border-dashed border-slate-700/50 rounded-lg bg-slate-800/20">
                <p className="text-slate-400 text-sm mb-4 max-w-xs">
                  {sponsors.length > 0 
                    ? "Join these amazing creators and studios in supporting our project!" 
                    : "Sponsor this open-source project to feature your studio or indie team's logo here!"}
                </p>
                <div className="flex gap-3 text-nowrap">
                  <Button
                    variant="outline"
                    onClick={() => window.open('https://github.com/sponsors/LongGil', '_blank')}
                    className="h-8 text-xs border-pink-500/30 text-pink-400 hover:bg-pink-500/10 hover:border-pink-500/50"
                  >
                    GitHub Sponsors
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => window.open('https://ko-fi.com/longgilstudio', '_blank')}
                    className="h-8 text-xs border-[#13C3FF]/30 text-[#13C3FF] hover:bg-[#13C3FF]/10 hover:border-[#13C3FF]/50"
                  >
                    Ko-fi
                  </Button>
                </div>
              </div>
            </div>

          </div>

          {/* Right Column: Output & Actions */}
          <div className="lg:col-span-8 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Results Output</h2>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={results.length === 0}
                  onClick={handleDownloadTxt}
                  icon={<FileDown />}
                  title={isMultiLang ? "Download ZIP" : "Download .txt"}
                >
                  {isMultiLang ? 'ZIP Archive' : 'TXT'}
                </Button>
                <Button
                  variant="outline"
                  disabled={results.length === 0}
                  onClick={handleDownloadCsv}
                  icon={<Download />}
                  title="Download .csv"
                >
                  CSV Report
                </Button>
              </div>
            </div>

            <ResultsTable entries={results} />
          </div>

        </div>
      </main>

      <DebugConsole />

      {isSettingsOpen && (
        <SettingsDialog
          onClose={() => setIsSettingsOpen(false)}
          provider={provider}
          setProvider={setProvider}
          lmStudioUrl={lmStudioUrl}
          setLmStudioUrl={setLmStudioUrl}
          cfGatewayUrl={cfGatewayUrl}
          setCfGatewayUrl={setCfGatewayUrl}
          apiKey={apiKey}
          setApiKey={setApiKey}
          batchSize={batchSize}
          setBatchSize={setBatchSize}
        />
      )}
    </div>
  );
};

export default App;