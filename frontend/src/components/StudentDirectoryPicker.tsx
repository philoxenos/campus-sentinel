import { useEffect, useState } from 'react';
import { Search, UserCheck } from 'lucide-react';
import type { DirectoryStudent } from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';

interface StudentDirectoryPickerProps {
  selectedId: number | null;
  onSelect: (student: DirectoryStudent | null) => void;
  label?: string;
}

export function StudentDirectoryPicker({
  selectedId,
  onSelect,
  label = 'Select Student from Active Directory *',
}: StudentDirectoryPickerProps) {
  const { settings } = useSettings();
  const [query, setQuery] = useState('');
  const [students, setStudents] = useState<DirectoryStudent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.directory.lookupStudents(query);
        if (active) setStudents(res.students || []);
      } catch {
        if (active) setStudents([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const selected = students.find((s) => s.id === selectedId) || null;
  const schoolPrefix = settings.school_short_name ? `${settings.school_short_name} ` : '';

  return (
    <div className="space-y-2.5">
      <label className="block text-base font-bold text-[var(--ink)]">{label}</label>
      <div className="relative">
        <Search className="w-5 h-5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          aria-label="Search student directory"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${schoolPrefix}student name or ID number...`}
          className="w-full min-h-[48px] pl-11 pr-4 py-2.5 rounded-xl border-2 bg-white text-base"
        />
      </div>

      <select
        aria-label={label}
        value={selectedId ?? ''}
        onChange={(e) => {
          const val = Number(e.target.value);
          const found = students.find((s) => s.id === val) || null;
          onSelect(found);
        }}
        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white font-medium"
      >
        <option value="">
          {loading ? 'Searching active student directory...' : '-- Choose a student --'}
        </option>
        {students.map((s) => (
          <option key={s.id} value={s.id}>
            {s.last_name}, {s.first_name} ({s.student_id_number} · Grade {s.grade_level} {s.section_name})
          </option>
        ))}
      </select>

      {selected && (
        <div className="inline-flex items-center gap-2 text-sm font-bold text-[var(--up-green)] bg-[var(--up-green-soft)] border border-[var(--up-green-border)] px-3.5 py-1.5 rounded-full">
          <UserCheck className="w-4 h-4 shrink-0" />
          <span>
            Linked: {selected.first_name} {selected.last_name} · Grade {selected.grade_level}{' '}
            {selected.section_name}
          </span>
        </div>
      )}
    </div>
  );
}
