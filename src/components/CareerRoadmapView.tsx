import React, { useEffect, useState } from 'react';
import {
  Map,
  Sparkles,
  CheckSquare,
  Square,
  Plus,
  Trash2,
  Clock,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { CareerRoadmap, RoadmapTask, UserProfile } from '../types/career';

interface CareerRoadmapViewProps {
  profile: UserProfile;
  onDataChanged: () => void;
}

const TASK_TYPE_LABEL: Record<RoadmapTask['task_type'], string> = {
  skill: 'Core Skill',
  project: 'Project Idea',
  certification: 'Certification',
  practice: 'Practice Task',
  interview: 'Interview Milestone',
};

export default function CareerRoadmapView({ profile, onDataChanged }: CareerRoadmapViewProps) {
  const [roadmaps, setRoadmaps] = useState<CareerRoadmap[]>([]);
  const [active, setActive] = useState<CareerRoadmap | null>(null);

  const [targetRole, setTargetRole] = useState(profile.target_role || '');
  const [education, setEducation] = useState(profile.education || '');
  const [experience, setExperience] = useState(profile.experience_years || '');
  const [currentSkillsText, setCurrentSkillsText] = useState(profile.skills.join(', '));
  const [interestsText, setInterestsText] = useState(profile.career_interests.join(', '));
  const [weeklyHours, setWeeklyHours] = useState(10);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add custom milestone task
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState<RoadmapTask['task_type']>('practice');
  const [newTaskHours, setNewTaskHours] = useState(3);
  const [filterType, setFilterType] = useState<string>('all');

  async function loadRoadmaps() {
    try {
      const res = await apiRequest<{ roadmaps: CareerRoadmap[] }>('/roadmaps');
      setRoadmaps(res.roadmaps);
      if (res.roadmaps.length > 0 && !active) {
        setActive(res.roadmaps[0]);
      }
    } catch {
      // handled cleanly
    }
  }

  useEffect(() => {
    loadRoadmaps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    try {
      const res = await apiRequest<{ roadmap: CareerRoadmap }>('/roadmaps/generate', {
        method: 'POST',
        body: {
          target_role: targetRole.trim(),
          education: education.trim(),
          experience: experience.trim(),
          current_skills: currentSkillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          interests: interestsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          weekly_hours: weeklyHours,
        },
      });
      setRoadmaps((prev) => [res.roadmap, ...prev]);
      setActive(res.roadmap);
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate roadmap.');
    } finally {
      setGenerating(false);
    }
  }

  async function toggleTask(task: RoadmapTask) {
    try {
      const res = await apiRequest<{ roadmap: CareerRoadmap }>(`/roadmaps/tasks/${task.id}`, {
        method: 'PUT',
        body: { completed: !task.completed },
      });
      setActive(res.roadmap);
      setRoadmaps((prev) => prev.map((r) => (r.id === res.roadmap.id ? res.roadmap : r)));
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update milestone.');
    }
  }

  async function addCustomTask(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !newTaskTitle.trim()) return;
    try {
      const res = await apiRequest<{ roadmap: CareerRoadmap }>(`/roadmaps/${active.id}/tasks`, {
        method: 'POST',
        body: {
          title: newTaskTitle.trim(),
          task_type: newTaskType,
          estimated_hours: newTaskHours,
          phase_index: active.phases[0]?.index ?? 0,
          phase_title: active.phases[0]?.title ?? 'Custom Milestones',
        },
      });
      setActive(res.roadmap);
      setRoadmaps((prev) => prev.map((r) => (r.id === res.roadmap.id ? res.roadmap : r)));
      setNewTaskTitle('');
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add custom milestone.');
    }
  }

  async function deleteTask(taskId: number) {
    try {
      const res = await apiRequest<{ roadmap: CareerRoadmap }>(`/roadmaps/tasks/${taskId}`, {
        method: 'DELETE',
      });
      setActive(res.roadmap);
      setRoadmaps((prev) => prev.map((r) => (r.id === res.roadmap.id ? res.roadmap : r)));
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete milestone.');
    }
  }

  async function deleteRoadmap(id: number) {
    try {
      await apiRequest(`/roadmaps/${id}`, { method: 'DELETE' });
      const next = roadmaps.filter((r) => r.id !== id);
      setRoadmaps(next);
      if (active?.id === id) setActive(next[0] ?? null);
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete roadmap.');
    }
  }

  const completedCount = active ? active.tasks.filter((t) => t.completed).length : 0;
  const totalCount = active ? active.tasks.length : 0;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">AI Career Roadmap</h2>
        <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
          Build a phased learning plan with required skills, portfolio projects, certifications, practice tasks, and interview milestones.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Generator + Saved Roadmaps */}
        <div className="lg:col-span-4 space-y-6">
          <form
            onSubmit={handleGenerate}
            className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3.5"
          >
            <h3 className="text-sm font-bold">Generate Personalized Plan</h3>

            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Target Role *
              </label>
              <input
                required
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g., Machine Learning Engineer"
                className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Education Background
              </label>
              <input
                value={education}
                onChange={(e) => setEducation(e.target.value)}
                placeholder="e.g., B.S. Computer Science (Junior)"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Current Experience
              </label>
              <input
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                placeholder="e.g., 1 internship / 2 years backend dev"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Current Skills (comma-separated)
              </label>
              <input
                value={currentSkillsText}
                onChange={(e) => setCurrentSkillsText(e.target.value)}
                placeholder="Python, SQL, Git, React"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Career Interests
              </label>
              <input
                value={interestsText}
                onChange={(e) => setInterestsText(e.target.value)}
                placeholder="Applied AI, Distributed Systems, FinTech"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-[#66758D] dark:text-[#9AA8C0] mb-1">
                <span>Weekly Learning Time</span>
                <span className="font-mono tabular-nums font-semibold text-[#182238] dark:text-[#F4F6FF]">
                  {weeklyHours} hrs / week
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={40}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value))}
                className="w-full accent-[#7865F5]"
              />
            </div>

            <button
              type="submit"
              disabled={generating}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{generating ? 'Building Roadmap...' : 'Generate AI Roadmap'}</span>
            </button>
          </form>

          {/* Saved Roadmaps */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
            <h3 className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
              Saved Roadmaps ({roadmaps.length})
            </h3>
            {roadmaps.length === 0 ? (
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                Generated plans are saved here so you can check off milestones across sessions.
              </p>
            ) : (
              <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                {roadmaps.map((rm) => {
                  const done = rm.tasks.filter((t) => t.completed).length;
                  const pct = rm.tasks.length ? Math.round((done / rm.tasks.length) * 100) : 0;
                  return (
                    <div
                      key={rm.id}
                      className={`py-2.5 flex items-center justify-between gap-2 ${
                        active?.id === rm.id ? 'text-[#6653E8] dark:text-[#A78BFA]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActive(rm)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-xs font-semibold truncate">{rm.title}</p>
                        <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] font-mono tabular-nums">
                          {pct}% complete ({done}/{rm.tasks.length}) · {rm.weekly_hours}h/wk
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRoadmap(rm.id)}
                        className="p-1 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                        aria-label="Delete roadmap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Roadmap Detail & Interactive Checklist */}
        <div className="lg:col-span-8 space-y-6">
          {!active ? (
            <div className="p-12 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-2">
              <Map className="w-7 h-7 mx-auto text-[#6653E8] dark:text-[#38D9F5]" />
              <p className="text-sm font-semibold">Create your first AI Career Roadmap</p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                Enter your target role, current skills, and weekly learning hours to generate a tailored, trackable study and interview milestone plan.
              </p>
            </div>
          ) : (
            <>
              <div className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-[#6653E8] dark:text-[#A78BFA]">
                      AI-Generated Learning Plan · {active.weekly_hours} hrs/week
                    </p>
                    <h3 className="text-xl font-bold mt-0.5">{active.title}</h3>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#15803D] dark:text-[#46D6A0]">
                      {progressPct}%
                    </p>
                    <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] font-mono tabular-nums">
                      {completedCount} of {totalCount} milestones done
                    </p>
                  </div>
                </div>

                <div className="h-2 rounded-full bg-[#EEF1F8] dark:bg-[#1B2640] overflow-hidden">
                  <div
                    className="h-full rounded-full cp-success-accent transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="space-y-2 pt-2">
                  <p className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                    Current-Skill Assessment
                  </p>
                  <p className="text-sm leading-relaxed">{active.skill_assessment}</p>
                </div>

                {active.required_skills.length > 0 && (
                  <div className="pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                    <p className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Required Target Skills
                    </p>
                    <p className="text-xs leading-relaxed">{active.required_skills.join(' · ')}</p>
                  </div>
                )}
              </div>

              {/* Filter & Add Custom Milestone */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640]">
                    {(['all', 'skill', 'project', 'certification', 'practice', 'interview'] as const).map(
                      (t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setFilterType(t)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                            filterType === t
                              ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                              : 'text-[#66758D] dark:text-[#9AA8C0]'
                          }`}
                        >
                          {t === 'all' ? 'All' : TASK_TYPE_LABEL[t]}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <form onSubmit={addCustomTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                  <input
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Add a custom milestone or study task..."
                    className="sm:col-span-6 px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  />
                  <select
                    value={newTaskType}
                    onChange={(e) => setNewTaskType(e.target.value as RoadmapTask['task_type'])}
                    className="sm:col-span-3 px-2.5 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  >
                    {Object.entries(TASK_TYPE_LABEL).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={newTaskHours}
                    onChange={(e) => setNewTaskHours(Number(e.target.value))}
                    className="sm:col-span-1 px-2 py-2 rounded-xl text-xs font-mono tabular-nums bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                    title="Estimated hours"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </form>
              </div>

              {/* Phased Milestones */}
              <div className="space-y-4">
                {(active.phases.length > 0
                  ? active.phases
                  : [{ index: 0, title: 'Learning Milestones', duration_weeks: 4, goal: '' }]
                ).map((phase) => {
                  const phaseTasks = active.tasks.filter(
                    (t) =>
                      t.phase_index === phase.index &&
                      (filterType === 'all' || t.task_type === filterType)
                  );
                  if (phaseTasks.length === 0 && filterType !== 'all') return null;
                  return (
                    <div
                      key={phase.index}
                      className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3 pb-2 border-b border-[#E5E9F2] dark:border-white/10">
                        <div>
                          <h4 className="text-sm font-bold">{phase.title}</h4>
                          {phase.goal && (
                            <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] mt-0.5">
                              {phase.goal}
                            </p>
                          )}
                        </div>
                        <span className="text-xs font-mono tabular-nums text-[#66758D] dark:text-[#9AA8C0] shrink-0">
                          ~{phase.duration_weeks} wks
                        </span>
                      </div>

                      {phaseTasks.length === 0 ? (
                        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                          No tasks in this phase yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                          {phaseTasks.map((task) => (
                            <div
                              key={task.id}
                              className="py-3 flex items-start justify-between gap-3"
                            >
                              <button
                                type="button"
                                onClick={() => toggleTask(task)}
                                className="flex items-start gap-3 text-left flex-1 cursor-pointer"
                              >
                                {task.completed ? (
                                  <CheckSquare className="w-4 h-4 text-[#46D6A0] shrink-0 mt-0.5" />
                                ) : (
                                  <Square className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] shrink-0 mt-0.5" />
                                )}
                                <div className="space-y-0.5">
                                  <p
                                    className={`text-sm font-semibold ${
                                      task.completed
                                        ? 'line-through text-[#66758D] dark:text-[#9AA8C0]'
                                        : ''
                                    }`}
                                  >
                                    {task.title}
                                  </p>
                                  {task.description && (
                                    <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] leading-relaxed">
                                      {task.description}
                                    </p>
                                  )}
                                  <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] flex items-center gap-2 pt-0.5">
                                    <span className="text-[#6653E8] dark:text-[#38D9F5] font-medium">
                                      {TASK_TYPE_LABEL[task.task_type] ?? task.task_type}
                                    </span>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                      <Clock className="w-3 h-3" />
                                      {task.estimated_hours}h
                                    </span>
                                  </p>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => deleteTask(task.id)}
                                className="p-1 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                                aria-label="Remove task"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
