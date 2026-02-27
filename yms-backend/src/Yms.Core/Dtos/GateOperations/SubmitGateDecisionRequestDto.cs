using Yms.Core.Enums;

namespace Yms.Core.Dtos.GateOperations;

public sealed record SubmitGateDecisionRequestDto(
    GateOperationDecision Decision,
    string? Reason,
    string? Notes);
