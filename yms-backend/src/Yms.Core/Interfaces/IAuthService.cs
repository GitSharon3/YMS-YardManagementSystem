using Yms.Core.Dtos.Auth;
using Yms.Core.Entities;

namespace Yms.Core.Interfaces;

public interface IAuthService
{
    Task<LoginResponseDto> LoginAsync(LoginRequestDto request, CancellationToken cancellationToken);
    Task<LoginResponseDto> LoginWithUserAsync(User user, CancellationToken cancellationToken);
}
