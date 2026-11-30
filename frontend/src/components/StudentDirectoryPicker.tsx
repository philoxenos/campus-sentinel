import { useEffect, useState } from 'react';
import { Search, UserCheck } from 'lucide-react';
import type { DirectoryStudent } from '../types';
import { api } from '../services/api';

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

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-slate-700">{label}</label>
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search student name or ID (e.g., Juan, UPIS-2026)..."
          className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        />
      </div>

      <select
        value={selectedId ?? ''}
        onChange={(e) => {
          const val = Number(e.target.value);
          const found = students.find((s) => s.id === val) || null;
          onSelect(found);
        }}
        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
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
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full">
          <UserCheck className="w-3 h-3" />
          Linked: {selected.first_name} {selected.last_name} · Grade {selected.grade_level} {selected.section_name}
        </div>
      )}
    </div>
  );
}
