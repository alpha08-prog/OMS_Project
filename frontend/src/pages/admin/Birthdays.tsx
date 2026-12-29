import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DashboardSidebar } from "@/components/layout/DashboardSidebar";
import { birthdayApi, type ApiResponse, type Birthday } from "@/lib/api";
import { DateRangeFilter } from "@/components/common/DateRangeFilter";
import { SearchBar } from "@/components/common/SearchBar";
import { Pagination, usePagination } from "@/components/common/Pagination";
import { TruncationNotice } from "@/components/common/TruncationNotice";
import { ExportCsvButton } from "@/components/common/ExportCsvButton";
import { CardListSkeleton } from "@/components/common/Skeletons";
import { CONSTITUENCY_OPTIONS } from "@/lib/constituencies";
import type { CsvColumn } from "@/lib/exportCsv";
import { RefreshCw, Cake, Gift, Calendar, Phone, User, Trash2, Pencil } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

// Same categories as the Add Birthday form.
const RELATION_OPTIONS = [
  { value: "Party Worker", label: "Party Worker" },
  { value: "VIP", label: "VIP" },
  { value: "Official", label: "Government Official" },
  { value: "Family", label: "Family Member" },
  { value: "Supporter", label: "Supporter" },
  { value: "Business", label: "Business Contact" },
  { value: "Media", label: "Media Person" },
  { value: "Other", label: "Other" },
];

export default function Birthdays() {
  const [birthdays, setBirthdays] = useState<Birthday[]>([]);
  // Server meta for the main list — carries the real total when the datastore
  // could count it, so the limit=200 cap below can admit what it is hiding.
  const [listMeta, setListMeta] = useState<ApiResponse<Birthday[]>["meta"]>();
  const [todayBirthdays, setTodayBirthdays] = useState<Birthday[]>([]);
  const [upcomingBirthdays, setUpcomingBirthdays] = useState<Birthday[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Filters
  const [filterMonth, setFilterMonth] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  // Client-side constituency filter over the main birthday list.
  const [constituency, setConstituency] = useState("");
  // Client-side source filter — birthdays are aggregated from direct entries,
  // visitor logs, and train passengers; this narrows to one origin.
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  
  // Delete dialog
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedBirthday, setSelectedBirthday] = useState<Birthday | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Edit dialog — corrections for name / DOB / phone / category etc.
  const [editBirthday, setEditBirthday] = useState<Birthday | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const fetchBirthdays = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // limit=200 (was 50) — the list was silently clipping at 50 entries,
      // which also made the "Total Birthdays" stat wrong once real data grew.
      const params: Record<string, string> = { limit: '200' };
      if (filterMonth && filterMonth !== "all") {
        params.month = filterMonth;
      }
      if (searchQuery) {
        params.search = searchQuery;
      }
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      
      const [allRes, todayRes, upcomingRes] = await Promise.all([
        birthdayApi.getAll(params),
        birthdayApi.getTodayBirthdays(),
        birthdayApi.getUpcoming(),
      ]);
      
      // Handle response structure
      let birthdaysArray: Birthday[] = [];
      if (allRes) {
        if (Array.isArray(allRes)) {
          birthdaysArray = allRes;
        } else if (allRes.data && Array.isArray(allRes.data)) {
          birthdaysArray = allRes.data;
        }
      }
      setBirthdays(birthdaysArray);
      setListMeta(Array.isArray(allRes) ? undefined : allRes?.meta);
      setTodayBirthdays(Array.isArray(todayRes) ? todayRes : []);
      setUpcomingBirthdays(Array.isArray(upcomingRes) ? upcomingRes : []);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Failed to load birthdays";
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [filterMonth, searchQuery, startDate, endDate]);

  useEffect(() => {
    fetchBirthdays();
  }, [fetchBirthdays]);

  const handleSearch = () => {
    fetchBirthdays();
  };

  const openEdit = (b: Birthday) => {
    setEditError(null);
    setEditForm({
      name: b.name ?? "",
      phone: b.phone ?? "",
      // Catalyst "YYYY-MM-DD ..." or ISO → the date part for <input type="date">
      dob: b.dob ? String(b.dob).slice(0, 10) : "",
      relation: b.relation ?? "",
      constituency: b.constituency ?? "",
      wardVillage: b.wardVillage ?? "",
      notes: b.notes ?? "",
    });
    setEditBirthday(b);
  };

  const editChange = (field: string, value: string) =>
    setEditForm((p) => ({ ...p, [field]: value }));

  const saveEdit = async () => {
    if (!editBirthday) return;
    if (!editForm.name.trim()) {
      setEditError("Name is required.");
      return;
    }
    if (!editForm.dob) {
      setEditError("Date of birth is required.");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      await birthdayApi.update(editBirthday.id, {
        name: editForm.name,
        phone: editForm.phone || undefined,
        dob: editForm.dob,
        relation: editForm.relation,
        constituency: editForm.constituency || undefined,
        wardVillage: editForm.wardVillage || undefined,
        notes: editForm.notes || undefined,
      });
      setEditBirthday(null);
      fetchBirthdays();
    } catch (err: unknown) {
      setEditError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Failed to save changes."
      );
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedBirthday) return;
    
    setDeleting(true);
    try {
      await birthdayApi.delete(selectedBirthday.id);
      setDeleteDialogOpen(false);
      setSelectedBirthday(null);
      fetchBirthdays();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Failed to delete birthday";
      setError(errorMessage);
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("en-IN", {
      day: 'numeric',
      month: 'short',
    });
  };

  const formatFullDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("en-IN", {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const isTodayBirthday = (dob: string) => {
    const date = new Date(dob);
    const today = new Date();
    return date.getDate() === today.getDate() && date.getMonth() === today.getMonth();
  };

  const csvColumns: CsvColumn<Birthday>[] = [
    { header: "Name", value: (b) => b.name },
    { header: "DOB", value: (b) => b.dob },
    { header: "Relation", value: (b) => b.relation },
    { header: "Phone", value: (b) => b.phone },
    { header: "Constituency", value: (b) => b.constituency },
    { header: "Ward/Village", value: (b) => b.wardVillage },
    { header: "Notes", value: (b) => b.notes },
    { header: "Added By", value: (b) => b.createdBy?.name },
  ];

  // Constituency filter is client-side (search/month/date go to the server);
  // narrows the main list before it is paginated.
  const filteredBirthdays = birthdays.filter((b) => {
    if (constituency && b.constituency !== constituency) return false;
    // Rows without a source predate the source column — they are direct
    // birthday entries, so group them under BIRTHDAY.
    if (sourceFilter !== "all" && (b.source ?? "BIRTHDAY") !== sourceFilter) return false;
    return true;
  });

  // Client-side pagination — 10 rows per page over the main birthday list
  // (the Today banner and Upcoming section are not paginated).
  const pager = usePagination(filteredBirthdays, 10);

  const getRelationBadgeColor = (relation: string) => {
    switch (relation) {
      case 'VIP': return 'bg-purple-100 text-purple-800';
      case 'Family': return 'bg-pink-100 text-pink-800';
      case 'Official': return 'bg-blue-100 text-blue-800';
      case 'Party Worker': return 'bg-orange-100 text-orange-800';
      case 'Media': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getSourceBadge = (source?: Birthday['source']) => {
    switch (source) {
      case 'VISITOR':
        return { label: 'Visitor', className: 'bg-teal-100 text-teal-800' };
      case 'TRAIN':
        return { label: 'Train', className: 'bg-indigo-100 text-indigo-800' };
      default:
        return { label: 'Birthday', className: 'bg-pink-100 text-pink-800' };
    }
  };

  return (
    <div className="flex min-h-screen bg-background">
      <DashboardSidebar />

      <main className="flex-1 overflow-auto">
        <div className="w-full min-h-screen bg-gradient-to-b from-pink-50/60 to-white px-6 py-6">
          <div className="max-w-7xl mx-auto space-y-6">

            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-semibold text-pink-900 flex items-center gap-2">
                  <Cake className="h-6 w-6" />
                  Birthdays
                </h1>
                <p className="text-sm text-muted-foreground">
                  Birthday reminders added by staff
                </p>
              </div>
              <Button variant="outline" onClick={fetchBirthdays} disabled={loading}>
                <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>

            {/* Today's Birthdays Banner */}
            {todayBirthdays.length > 0 && (
              <Card className="rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 text-white border-0">
                <CardContent className="p-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-white/20 rounded-xl">
                      <Gift className="h-8 w-8" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold">Today's Birthdays! 🎉</h2>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {todayBirthdays.map((b) => (
                          <Badge key={b.id} className="bg-white/20 text-white text-sm px-3 py-1">
                            {b.name} {b.phone && `• ${b.phone}`}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Stats Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card className="rounded-xl bg-pink-50 border-pink-200">
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-3xl font-bold text-pink-900 leading-tight">{birthdays.length}</p>
                    <p className="text-sm text-pink-700 mt-1">Total Birthdays</p>
                  </div>
                  <div className="p-3 bg-pink-100 rounded-lg flex-shrink-0">
                    <Cake className="h-6 w-6 text-pink-600" />
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-xl bg-rose-50 border-rose-200">
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-3xl font-bold text-rose-900 leading-tight">{todayBirthdays.length}</p>
                    <p className="text-sm text-rose-700 mt-1">Today</p>
                  </div>
                  <div className="p-3 bg-rose-100 rounded-lg flex-shrink-0">
                    <Gift className="h-6 w-6 text-rose-600" />
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-xl bg-amber-50 border-amber-200">
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-3xl font-bold text-amber-900 leading-tight">{upcomingBirthdays.length}</p>
                    <p className="text-sm text-amber-700 mt-1">Upcoming (7 days)</p>
                  </div>
                  <div className="p-3 bg-amber-100 rounded-lg flex-shrink-0">
                    <Calendar className="h-6 w-6 text-amber-600" />
                  </div>
                </CardContent>
              </Card>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg">
                {error}
              </div>
            )}

            {/* Filters */}
            <Card className="rounded-2xl border border-pink-100">
              <CardContent className="px-5 py-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="flex gap-2 flex-1 min-w-0">
                    <SearchBar
                      value={searchQuery}
                      onChange={setSearchQuery}
                      onSubmit={handleSearch}
                      placeholder="Search by name, phone, constituency, or village"
                      className="flex-1"
                    />
                    <Button variant="outline" onClick={handleSearch} className="h-10 flex-shrink-0">
                      Search
                    </Button>
                  </div>

                  <div className="w-full sm:w-[220px] flex-shrink-0">
                    <Select value={filterMonth} onValueChange={setFilterMonth}>
                      <SelectTrigger className="h-10 w-full">
                        <SelectValue placeholder="Filter by Month" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Months</SelectItem>
                        <SelectItem value="1">January</SelectItem>
                        <SelectItem value="2">February</SelectItem>
                        <SelectItem value="3">March</SelectItem>
                        <SelectItem value="4">April</SelectItem>
                        <SelectItem value="5">May</SelectItem>
                        <SelectItem value="6">June</SelectItem>
                        <SelectItem value="7">July</SelectItem>
                        <SelectItem value="8">August</SelectItem>
                        <SelectItem value="9">September</SelectItem>
                        <SelectItem value="10">October</SelectItem>
                        <SelectItem value="11">November</SelectItem>
                        <SelectItem value="12">December</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-full sm:w-[220px] flex-shrink-0">
                    <Select
                      value={constituency || "all"}
                      onValueChange={(v) => setConstituency(v === "all" ? "" : v)}
                    >
                      <SelectTrigger className="h-10 w-full">
                        <SelectValue placeholder="Constituency" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All constituencies</SelectItem>
                        {CONSTITUENCY_OPTIONS.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-full sm:w-[190px] flex-shrink-0">
                    <Select value={sourceFilter} onValueChange={setSourceFilter}>
                      <SelectTrigger className="h-10 w-full">
                        <SelectValue placeholder="Source" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Sources</SelectItem>
                        <SelectItem value="BIRTHDAY">Birthday Entries</SelectItem>
                        <SelectItem value="VISITOR">From Visitors</SelectItem>
                        <SelectItem value="TRAIN">From Train Passengers</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {(filterMonth !== "all" || searchQuery || constituency || sourceFilter !== "all") && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => { setFilterMonth("all"); setSearchQuery(""); setConstituency(""); setSourceFilter("all"); }}
                      className="h-10 flex-shrink-0"
                    >
                      Clear Filters
                    </Button>
                  )}

                  <div className="flex-shrink-0 sm:ml-auto">
                    <ExportCsvButton
                      rows={filteredBirthdays}
                      columns={csvColumns}
                      filename="birthdays"
                    />
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t">
                  <p className="text-xs text-muted-foreground mb-2">Filter by date added</p>
                  <DateRangeFilter
                    startDate={startDate}
                    endDate={endDate}
                    onStartDateChange={setStartDate}
                    onEndDateChange={setEndDate}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Upcoming Birthdays */}
            {upcomingBirthdays.length > 0 && (
              <Card className="rounded-2xl shadow-sm border border-amber-200 bg-amber-50/50">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2 text-amber-800">
                    <Calendar className="h-5 w-5" />
                    Upcoming Birthdays (Next 7 Days)
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {upcomingBirthdays.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between p-3 rounded-xl border bg-white"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-amber-100 rounded-lg">
                          <User className="h-4 w-4 text-amber-600" />
                        </div>
                        <div>
                          <p className="font-medium">{b.name}</p>
                          {b.phone && (
                            <p className="text-sm text-muted-foreground flex items-center gap-1">
                              <Phone className="h-3 w-3" /> {b.phone}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {b.isOfficial && (
                          <Badge className="bg-blue-600 hover:bg-blue-600 text-white">Official</Badge>
                        )}
                        <Badge className={getRelationBadgeColor(b.relation)}>{b.relation}</Badge>
                        <Badge variant="outline">🎂 {formatDate(b.dob)}</Badge>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Birthday List */}
            <Card className="rounded-2xl shadow-sm border border-pink-100">
              <CardHeader>
                <CardTitle className="text-lg">
                  All Birthdays ({filteredBirthdays.length})
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* The fetch is capped at 200 and paged in the browser, so the
                    pager alone reads as "this is all of them". Compare against
                    the server's real total and say otherwise when it isn't.
                    `loaded` is the server row count, NOT filteredBirthdays —
                    a constituency/source filter must not trigger the warning. */}
                <TruncationNotice
                  loaded={birthdays.length}
                  total={listMeta?.total}
                  totalKnown={listMeta?.totalKnown}
                  hint="Use search, the month filter or the date range to reach the rest."
                />

                {loading ? (
                  <CardListSkeleton rows={5} />
                ) : filteredBirthdays.length === 0 ? (
                  <div className="text-center py-8">
                    <Cake className="h-12 w-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-muted-foreground">No birthdays found</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Staff can add birthdays from their dashboard
                    </p>
                  </div>
                ) : (
                  pager.pageItems.map((b) => (
                    <div
                      key={b.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border bg-white hover:bg-pink-50/40 transition ${
                        isTodayBirthday(b.dob) ? 'border-pink-400 bg-pink-50' : ''
                      }`}
                    >
                      <div className="flex items-start gap-4 min-w-0 flex-1">
                        <div className={`p-2 rounded-lg flex-shrink-0 ${isTodayBirthday(b.dob) ? 'bg-pink-200' : 'bg-pink-100'}`}>
                          <User className="h-5 w-5 text-pink-600" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-pink-900 flex items-center gap-2 flex-wrap">
                            {b.name}
                            <Badge className={`${getSourceBadge(b.source).className} text-xs px-2 py-0`}>
                              {getSourceBadge(b.source).label}
                            </Badge>
                            {b.isOfficial && (
                              <Badge className="bg-blue-600 hover:bg-blue-600 text-white text-xs px-2 py-0">
                                Official
                              </Badge>
                            )}
                            {isTodayBirthday(b.dob) && (
                              <span className="text-lg">🎉</span>
                            )}
                          </p>
                          {b.phone && (
                            <p className="text-sm text-muted-foreground flex items-center gap-1">
                              <Phone className="h-3 w-3" /> {b.phone}
                            </p>
                          )}
                          {(b.constituency || b.wardVillage) && (
                            <p className="text-xs text-muted-foreground mt-1">
                              {b.constituency || 'N/A'}
                              {b.wardVillage ? ` / ${b.wardVillage}` : ''}
                            </p>
                          )}
                          {b.notes && (
                            <p className="text-sm text-muted-foreground mt-1 break-words">{b.notes}</p>
                          )}
                          {b.createdBy && (
                            <p className="text-xs text-muted-foreground mt-1">
                              Added by: {b.createdBy.name}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                        <Badge className={getRelationBadgeColor(b.relation)}>{b.relation}</Badge>
                        <Badge variant="outline">
                          🎂 {formatFullDate(b.dob)}
                        </Badge>
                        {isTodayBirthday(b.dob) && (
                          <Badge className="bg-pink-500 text-white">
                            Today!
                          </Badge>
                        )}
                        {b.canDelete ? (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Edit"
                              onClick={() => openEdit(b)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => {
                                setSelectedBirthday(b);
                                setDeleteDialogOpen(true);
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled
                            className="text-muted-foreground cursor-not-allowed"
                            title="Manage from the originating record"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}

                <Pagination
                  page={pager.page}
                  totalPages={pager.totalPages}
                  total={pager.total}
                  rangeStart={pager.rangeStart}
                  rangeEnd={pager.rangeEnd}
                  onChange={pager.setPage}
                />
              </CardContent>
            </Card>

          </div>
        </div>

        {/* Edit Dialog */}
        <Dialog open={!!editBirthday} onOpenChange={(open) => { if (!open) setEditBirthday(null); }}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Birthday — {editBirthday?.name}</DialogTitle>
              <DialogDescription>
                Correct the details below; changes apply everywhere this birthday appears.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Name</Label>
                <Input value={editForm.name ?? ""} onChange={(e) => editChange("name", e.target.value)} />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={editForm.phone ?? ""} onChange={(e) => editChange("phone", e.target.value)} maxLength={10} />
              </div>
              <div>
                <Label>Date of Birth</Label>
                <Input type="date" value={editForm.dob ?? ""} onChange={(e) => editChange("dob", e.target.value)} />
              </div>
              <div>
                <Label>Category/Relation</Label>
                <Select value={editForm.relation ?? ""} onValueChange={(v) => editChange("relation", v)}>
                  <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                  <SelectContent>
                    {RELATION_OPTIONS.map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Constituency</Label>
                <Input value={editForm.constituency ?? ""} onChange={(e) => editChange("constituency", e.target.value)} />
              </div>
              <div>
                <Label>Ward / Village</Label>
                <Input value={editForm.wardVillage ?? ""} onChange={(e) => editChange("wardVillage", e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <Label>Notes</Label>
                <Textarea value={editForm.notes ?? ""} onChange={(e) => editChange("notes", e.target.value)} className="min-h-[70px]" />
              </div>
            </div>
            {editError && (
              <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded px-3 py-2">
                {editError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditBirthday(null)} disabled={editSaving}>
                Cancel
              </Button>
              <Button onClick={saveEdit} disabled={editSaving} className="bg-pink-600 hover:bg-pink-700">
                {editSaving ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete Birthday Entry</DialogTitle>
              <DialogDescription>
                Are you sure you want to delete the birthday entry for "{selectedBirthday?.name}"? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
                Cancel
              </Button>
              <Button 
                variant="destructive" 
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
