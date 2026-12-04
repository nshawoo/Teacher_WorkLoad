import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Download,
  Edit2,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Room, RoomType, ScheduleSlot } from '../types/workload';
import { downloadRoomTemplate } from '../utils/excel';
import { formatRoomType, getRoomBookedHours, SCHEDULE_DAYS, SCHEDULE_HOURS } from '../utils/schedule';

interface RoomsViewProps {
  rooms: Room[];
  scheduleSlots: ScheduleSlot[];
  onAddRoom: (room: Omit<Room, 'id'>) => void;
  onUpdateRoom: (id: string, patch: Omit<Room, 'id'>) => void;
  onDeleteRoom: (id: string) => void;
  onOpenExcelImport: () => void;
  onViewRoomSchedule: (roomId: string) => void;
}

export const RoomsView: React.FC<RoomsViewProps> = ({
  rooms,
  scheduleSlots,
  onAddRoom,
  onUpdateRoom,
  onDeleteRoom,
  onOpenExcelImport,
  onViewRoomSchedule,
}) => {
  const [roomNumber, setRoomNumber] = useState('');
  const [block, setBlock] = useState('');
  const [capacity, setCapacity] = useState('40');
  const [type, setType] = useState<RoomType>('class');
  const [formError, setFormError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | RoomType>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    roomNumber: string;
    block: string;
    capacity: string;
    type: RoomType;
  }>({
    roomNumber: '',
    block: '',
    capacity: '',
    type: 'class',
  });
  const [editError, setEditError] = useState('');

  const totalWeeklySlots = SCHEDULE_DAYS.length * SCHEDULE_HOURS.length; // 30

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((r) => {
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (!q) return true;
      return (
        r.roomNumber.toLowerCase().includes(q) ||
        r.block.toLowerCase().includes(q) ||
        formatRoomType(r.type).toLowerCase().includes(q)
      );
    });
  }, [rooms, searchQuery, typeFilter]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const capNum = Number(capacity);
    if (!roomNumber.trim() || !block.trim()) {
      setFormError('Room Number and Block are required.');
      return;
    }
    if (!Number.isFinite(capNum) || capNum <= 0) {
      setFormError('Capacity must be a positive number.');
      return;
    }

    onAddRoom({
      roomNumber: roomNumber.trim(),
      block: block.trim(),
      capacity: Math.round(capNum),
      type,
    });

    setRoomNumber('');
    setBlock('');
    setCapacity('40');
    setType('class');
  };

  const startEdit = (room: Room) => {
    setEditingId(room.id);
    setEditError('');
    setEditDraft({
      roomNumber: room.roomNumber,
      block: room.block,
      capacity: String(room.capacity),
      type: room.type,
    });
  };

  const saveEdit = (id: string) => {
    const capNum = Number(editDraft.capacity);
    if (!editDraft.roomNumber.trim() || !editDraft.block.trim()) {
      setEditError('Room Number and Block are required.');
      return;
    }
    if (!Number.isFinite(capNum) || capNum <= 0) {
      setEditError('Capacity must be a positive number.');
      return;
    }

    onUpdateRoom(id, {
      roomNumber: editDraft.roomNumber.trim(),
      block: editDraft.block.trim(),
      capacity: Math.round(capNum),
      type: editDraft.type,
    });
    setEditingId(null);
    setEditError('');
  };

  return (
    <div className="space-y-6">
      {/* Add Room Form */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Add Room / Lab</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Register classrooms, laboratories, and seminar halls manually or import them from Excel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={downloadRoomTemplate}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Excel Template
            </button>
            <button
              type="button"
              onClick={onOpenExcelImport}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Import Rooms from Excel
            </button>
          </div>
        </div>

        <form onSubmit={handleAddSubmit} className="p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-end">
            <div className="sm:col-span-3">
              <label
                htmlFor="room-number"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Room Number
              </label>
              <input
                id="room-number"
                type="text"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="e.g. 104 or CS Lab 1"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="room-block"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Block
              </label>
              <input
                id="room-block"
                type="text"
                value={block}
                onChange={(e) => setBlock(e.target.value)}
                placeholder="e.g. Academic Block A"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="room-capacity"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Capacity
              </label>
              <input
                id="room-capacity"
                type="number"
                min={1}
                max={1000}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder="40"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="room-type"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Type
              </label>
              <select
                id="room-type"
                value={type}
                onChange={(e) => setType(e.target.value as RoomType)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="class">Class</option>
                <option value="lab">Lab</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Room
              </button>
            </div>
          </div>

          {formError && (
            <p className="mt-2.5 text-xs font-medium text-red-600">{formError}</p>
          )}
        </form>
      </section>

      {/* Rooms Directory Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-base font-semibold text-slate-900">
              Room Directory ({rooms.length})
            </h3>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['all', 'class', 'lab', 'other'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === t
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'all' ? 'All' : formatRoomType(t)}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search room or block..."
              className="w-60 rounded-md border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {editError && (
          <div className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs font-medium text-red-700">
            {editError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="py-3 pl-5 pr-3">Room Number</th>
                <th className="px-3 py-3">Block</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3 text-right">Capacity</th>
                <th className="px-3 py-3 text-right">Booked Hrs/Wk</th>
                <th className="px-3 py-3 text-right">Free Slots</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRooms.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                    {rooms.length === 0
                      ? 'No rooms registered yet. Add a room above or import from Excel.'
                      : 'No rooms match your current filter.'}
                  </td>
                </tr>
              ) : (
                filteredRooms.map((room) => {
                  const isEditing = editingId === room.id;
                  const booked = getRoomBookedHours(room.id, scheduleSlots, rooms);
                  const free = Math.max(0, totalWeeklySlots - booked);

                  if (isEditing) {
                    return (
                      <tr key={room.id} className="bg-blue-50/40">
                        <td className="py-2 pl-5 pr-2">
                          <input
                            type="text"
                            value={editDraft.roomNumber}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, roomNumber: e.target.value }))
                            }
                            className="w-32 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={editDraft.block}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, block: e.target.value }))
                            }
                            className="w-40 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={editDraft.type}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                type: e.target.value as RoomType,
                              }))
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            <option value="class">Class</option>
                            <option value="lab">Lab</option>
                            <option value="other">Other</option>
                          </select>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={1}
                            value={editDraft.capacity}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, capacity: e.target.value }))
                            }
                            className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono-tabular text-xs"
                          />
                        </td>
                        <td colSpan={2} className="px-3 py-2 text-right text-xs text-slate-500">
                          Editing room details
                        </td>
                        <td className="py-2 pl-2 pr-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(room.id)}
                              className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50"
                              title="Save changes"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                              title="Cancel"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={room.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pl-5 pr-3 font-medium text-slate-900">
                        {room.roomNumber}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{room.block}</td>
                      <td className="px-3 py-3 text-xs font-medium">
                        <span
                          className={
                            room.type === 'lab'
                              ? 'text-amber-800'
                              : room.type === 'class'
                                ? 'text-blue-700'
                                : 'text-slate-600'
                          }
                        >
                          {formatRoomType(room.type)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-700">
                        {room.capacity} seats
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-900 font-medium">
                        {booked} hrs
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-slate-600">
                        {free} / {totalWeeklySlots}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewRoomSchedule(room.id)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 transition-colors whitespace-nowrap"
                          >
                            <CalendarDays className="h-3.5 w-3.5" />
                            Schedule
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(room)}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            title="Edit room"
                            aria-label={`Edit ${room.roomNumber}`}
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRoom(room.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                            title="Delete room"
                            aria-label={`Delete ${room.roomNumber}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
