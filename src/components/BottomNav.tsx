import React from 'react';
import { Cloud, Dumbbell, Flame, ListChecks } from 'lucide-react';

export type NavTab = 'today' | 'routines' | 'exercises' | 'sync';

interface BottomNavProps {
  activeTab: NavTab;
  onChange: (tab: NavTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onChange }) => {
  const items: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'today', label: 'Workout', icon: <Flame size={20} /> },
    { id: 'routines', label: 'Routines', icon: <ListChecks size={20} /> },
    { id: 'exercises', label: 'Exercises', icon: <Dumbbell size={20} /> },
    { id: 'sync', label: 'Sync & Data', icon: <Cloud size={20} /> },
  ];

  return (
    <nav className="bottom-nav" aria-label="Primary Navigation">
      {items.map((item) => (
        <button
          key={item.id}
          id={`nav-tab-${item.id}`}
          type="button"
          className={`nav-btn ${activeTab === item.id ? 'nav-btn--active' : ''}`}
          aria-current={activeTab === item.id ? 'page' : undefined}
          onClick={() => onChange(item.id)}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
};
