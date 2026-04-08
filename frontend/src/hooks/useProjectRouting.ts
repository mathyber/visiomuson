import { useEffect, useRef } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { api, type Project, type User } from '../api/client.js';

interface Params {
  projectId?: string;
  authLoading: boolean;
  user: User | null;
  currentProject: Project | null;
  onProjectLoad: (project: Project) => Promise<void>;
  onDemoModeChange: (isDemo: boolean) => void;
  onProjectNameChange: (name: string) => void;
  navigate: NavigateFunction;
}

export function useProjectRouting({
  projectId,
  authLoading,
  user,
  currentProject,
  onProjectLoad,
  onDemoModeChange,
  onProjectNameChange,
  navigate,
}: Params) {
  const urlProjectAttemptedRef = useRef(false);

  useEffect(() => {
    onProjectNameChange(currentProject?.name ?? '');
  }, [currentProject, onProjectNameChange]);

  useEffect(() => {
    if (!currentProject) return;
    const path = `/projects/${currentProject.id}`;
    if (window.location.pathname !== path) {
      navigate(path, { replace: true });
    }
  }, [currentProject, navigate]);

  useEffect(() => {
    if (!projectId || urlProjectAttemptedRef.current) return;

    if (projectId === 'demo') {
      urlProjectAttemptedRef.current = true;
      api.projects.get('demo')
        .then((project) => {
          onProjectLoad(project);
          onDemoModeChange(true);
        })
        .catch(() => navigate('/new', { replace: true }));
      return;
    }

    if (authLoading) return;
    if (!user) return;

    urlProjectAttemptedRef.current = true;
    api.projects.get(projectId)
      .then((project) => onProjectLoad(project))
      .catch(() => navigate('/new', { replace: true }));
  }, [authLoading, user, projectId, onProjectLoad, onDemoModeChange, navigate]);
}
