import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useModalBackButton } from '../hooks/useAppNavigation';
import {
  type Exercise,
  KNOWN_SETTING_FIELDS,
  WEIGHT_MODE_LABELS,
  type WeightMode,
  type WeightUnit,
} from '../types/models';
import type { NewExerciseInput } from '../hooks/useWorkoutStore';

interface ExerciseModalProps {
  initial?: Exercise | null;
  onClose: () => void;
  onSave: (data: NewExerciseInput, existingId?: number) => void;
}

export const ExerciseModal: React.FC<ExerciseModalProps> = ({ initial, onClose, onSave }) => {
  useModalBackButton(true, onClose);
  const [name, setName] = useState(initial?.name ?? '');
  const [machineId, setMachineId] = useState(initial?.machine_id ?? '');
  const [weightMode, setWeightMode] = useState<WeightMode>(initial?.weight_mode ?? 'total');
  const [unit, setUnit] = useState<WeightUnit>(initial?.unit ?? 'lbs');
  const [cue, setCue] = useState(initial?.cue ?? '');

  const [settings, setSettings] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const f of KNOWN_SETTING_FIELDS) {
      map[f.key] = initial?.[f.key] ?? '';
    }
    return map;
  });

  const [showGeneric, setShowGeneric] = useState(
    Boolean(initial?.s1 || initial?.s2 || initial?.s3)
  );
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Exercise name is required.');
      return;
    }
    onSave(
      {
        name: name.trim(),
        machine_id: machineId.trim(),
        weight_mode: weightMode,
        unit,
        seat_height: settings.seat_height ?? '',
        back_pad: settings.back_pad ?? '',
        angle: settings.angle ?? '',
        cable_height: settings.cable_height ?? '',
        rack_height: settings.rack_height ?? '',
        safety_height: settings.safety_height ?? '',
        foot_pad: settings.foot_pad ?? '',
        s1: settings.s1 ?? '',
        s2: settings.s2 ?? '',
        s3: settings.s3 ?? '',
        cue: cue.trim(),
      },
      initial?.exercise_id
    );
    onClose();
  };

  const knownFields = KNOWN_SETTING_FIELDS.filter((f) => !f.isGeneric);
  const genericFields = KNOWN_SETTING_FIELDS.filter((f) => f.isGeneric);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="exercise-modal-title">
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="row-between">
          <h2 id="exercise-modal-title" className="page-title" style={{ fontSize: '1.15rem' }}>
            {initial ? 'Edit Exercise' : 'New Exercise'}
          </h2>
          <button
            type="button"
            className="btn--icon"
            onClick={onClose}
            aria-label="Close exercise modal"
          >
            <X size={18} />
          </button>
        </div>

        {error && <div className="alert-banner alert-banner--error">{error}</div>}

        <div className="field">
          <label className="field-label" htmlFor="ex-name-input">
            Exercise Name *
          </label>
          <input
            id="ex-name-input"
            className="input"
            type="text"
            placeholder="e.g. Pectoral Fly, Deadlift, Abs Roller"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            autoFocus
            required
          />
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="ex-machine-input">
              Machine / Gym ID
            </label>
            <input
              id="ex-machine-input"
              className="input mono"
              type="text"
              placeholder="e.g. 110"
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ex-unit-select">
              Unit
            </label>
            <select
              id="ex-unit-select"
              className="select"
              value={unit}
              disabled={weightMode === 'bodyweight'}
              onChange={(e) => setUnit(e.target.value as WeightUnit)}
            >
              <option value="lbs">lbs</option>
              <option value="kg">kg</option>
            </select>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="ex-weight-mode">
            Weight Mode
          </label>
          <select
            id="ex-weight-mode"
            className="select"
            value={weightMode}
            onChange={(e) => setWeightMode(e.target.value as WeightMode)}
          >
            {(Object.keys(WEIGHT_MODE_LABELS) as WeightMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {WEIGHT_MODE_LABELS[mode].label}
              </option>
            ))}
          </select>
          <p className="field-hint">{WEIGHT_MODE_LABELS[weightMode].helper}</p>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="ex-cue-input">
            Setup / Form Cue (optional)
          </label>
          <input
            id="ex-cue-input"
            className="input"
            type="text"
            placeholder="e.g. elbows, narrow grip"
            value={cue}
            onChange={(e) => setCue(e.target.value)}
          />
        </div>

        <hr className="divider" />

        <div>
          <p className="section-label">Machine &amp; Rack Settings (only filled fields are shown)</p>
          <div className="grid-2">
            {knownFields.map((field) => (
              <div className="field" key={field.key}>
                <label className="field-label" htmlFor={`ex-setting-${field.key}`}>
                  {field.label}
                </label>
                <input
                  id={`ex-setting-${field.key}`}
                  className="input mono"
                  type="text"
                  placeholder={field.placeholder}
                  value={settings[field.key] ?? ''}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                />
              </div>
            ))}
          </div>
        </div>

        <div>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setShowGeneric((v) => !v)}
            style={{ paddingLeft: 0 }}
          >
            {showGeneric ? 'Hide generic settings (S1–S3)' : '+ Add generic settings (S1, S2, S3)'}
          </button>
          {showGeneric && (
            <div className="grid-3" style={{ marginTop: 8 }}>
              {genericFields.map((field) => (
                <div className="field" key={field.key}>
                  <label className="field-label" htmlFor={`ex-setting-${field.key}`}>
                    {field.shortLabel}
                  </label>
                  <input
                    id={`ex-setting-${field.key}`}
                    className="input mono"
                    type="text"
                    placeholder={field.placeholder}
                    value={settings[field.key] ?? ''}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="row-between" style={{ marginTop: 6 }}>
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" id="save-exercise-btn" className="btn btn--primary" style={{ flex: 1 }}>
            {initial ? 'Save Changes' : 'Create Exercise'}
          </button>
        </div>
      </form>
    </div>
  );
};
