import type {
  BeneficiaryTransferRecord,
  FeedbackRecord,
  FeedbackStatus,
  PayoutMethod,
  TransferStatus,
} from '../types/database';

// Fetch all visitor feedback items for the Admin Feedback tab.
export async function getAdminFeedbackList(token: string): Promise<FeedbackRecord[]> {
  try {
    const res = await fetch('/api/admin/feedback', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { feedback?: FeedbackRecord[] };
    return Array.isArray(data.feedback) ? data.feedback : [];
  } catch {
    return [];
  }
}

// Approve a beneficiary assistance request and publish it as a verified donation case.
export async function approveAssistanceRequest(
  requestId: string,
  token: string
): Promise<{ ok: boolean; publicCode?: string; error?: string }> {
  try {
    const res = await fetch(`/api/admin/requests/${requestId}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      verifiedCase?: { publicCode?: string };
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || 'Action failed.' };
    return { ok: true, publicCode: data.verifiedCase?.publicCode };
  } catch {
    return { ok: false, error: 'Network error verifying request.' };
  }
}

// Reject a beneficiary assistance request so it is not published publicly.
export async function rejectAssistanceRequest(
  requestId: string,
  token: string
): Promise<{ ok: boolean; referenceTicket?: string; error?: string }> {
  try {
    const res = await fetch(`/api/admin/requests/${requestId}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      request?: { referenceTicket?: string };
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || 'Action failed.' };
    return { ok: true, referenceTicket: data.request?.referenceTicket };
  } catch {
    return { ok: false, error: 'Network error rejecting request.' };
  }
}

// Verify, reject, or close an organizer-submitted campaign with optional reviewer notes.
export async function updateCampaignDecision(
  campaignId: string,
  decision: 'verify' | 'reject' | 'close',
  notes: string,
  token: string
): Promise<{ ok: boolean; publicCode?: string; status?: string; error?: string }> {
  try {
    const res = await fetch(`/api/admin/campaigns/${campaignId}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ decision, notes }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      campaign?: { publicCode?: string; status?: string };
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || 'Unable to update campaign.' };
    return {
      ok: true,
      publicCode: data.campaign?.publicCode,
      status: data.campaign?.status,
    };
  } catch {
    return { ok: false, error: 'Network error updating campaign.' };
  }
}

// Permanently delete a rejected campaign entry.
export async function deleteRejectedCampaignById(
  campaignId: string,
  token: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/campaigns/${campaignId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: data.error || 'Unable to delete campaign.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error deleting campaign.' };
  }
}

// Record a simulated payout transfer to a verified beneficiary request.
export async function createBeneficiaryTransfer(
  payload: {
    requestId: string;
    payoutMethod: PayoutMethod;
    amountDzd: number;
    status: TransferStatus;
    adminNotes: string | null;
  },
  token: string
): Promise<{ ok: boolean; transfer?: BeneficiaryTransferRecord; error?: string }> {
  try {
    const res = await fetch('/api/admin/transfers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      transfer?: BeneficiaryTransferRecord;
      error?: string;
    };
    if (!res.ok || !data.transfer) {
      return { ok: false, error: data.error || 'Unable to create simulated transfer.' };
    }
    return { ok: true, transfer: data.transfer };
  } catch {
    return { ok: false, error: 'Network error creating transfer.' };
  }
}

// Update the status of an existing beneficiary transfer (pending, processing, completed).
export async function updateBeneficiaryTransferStatus(
  transferId: string,
  nextStatus: TransferStatus,
  token: string
): Promise<{ ok: boolean; referenceCode?: string; error?: string }> {
  try {
    const res = await fetch(`/api/admin/transfers/${transferId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      transfer?: { referenceCode?: string };
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || 'Unable to update transfer.' };
    return { ok: true, referenceCode: data.transfer?.referenceCode };
  } catch {
    return { ok: false, error: 'Network error updating transfer.' };
  }
}

// Export donations, transfers, or combined platform activity as a downloadable CSV file.
export async function downloadAdminCsvReport(
  type: 'all' | 'donations' | 'transfers',
  token: string
): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/reports/export?type=${type}&format=csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return false;

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sadaqati-${type}-report.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

// Approve an organizer or suspend/reactivate a user account.
export async function updateUserAccount(
  targetId: string,
  patch: { organizerApproved?: boolean; accountStatus?: 'active' | 'suspended' },
  token: string
): Promise<{ ok: boolean; email?: string; error?: string }> {
  try {
    const res = await fetch(`/api/admin/users/${targetId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      user?: { email?: string };
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || 'Unable to update user.' };
    return { ok: true, email: data.user?.email };
  } catch {
    return { ok: false, error: 'Network error updating user.' };
  }
}

// Update the investigation status of a suspicious campaign report.
export async function updateFraudReportStatus(
  reportId: string,
  status: 'investigating' | 'resolved' | 'dismissed',
  token: string
): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Mark visitor feedback as reviewed or pending.
export async function updateFeedbackStatus(
  feedbackId: string,
  nextStatus: FeedbackStatus,
  token: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/feedback/${feedbackId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: data.error || 'Unable to update feedback.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error updating feedback.' };
  }
}

// Delete a feedback entry from the admin moderation list.
export async function deleteFeedbackEntry(
  feedbackId: string,
  token: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/feedback/${feedbackId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: data.error || 'Unable to delete feedback.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error deleting feedback.' };
  }
}

// Download a private verification document uploaded by an applicant.
// Returns 'not_found' if the serverless host did not keep the file on disk so the UI can show a fallback preview.
export async function downloadPrivateDocument(
  filename: string,
  token: string
): Promise<'downloaded' | 'not_found' | 'error'> {
  try {
    const res = await fetch(`/api/uploads/private/${encodeURIComponent(filename)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return res.status === 404 ? 'not_found' : 'error';
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return 'downloaded';
  } catch {
    return 'error';
  }
}
