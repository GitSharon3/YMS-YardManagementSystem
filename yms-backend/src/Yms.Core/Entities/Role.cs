using Yms.Core.Common;

namespace Yms.Core.Entities;

public sealed class Role : LookupEntity
{
    public string Name { get; set; } = string.Empty;
}
