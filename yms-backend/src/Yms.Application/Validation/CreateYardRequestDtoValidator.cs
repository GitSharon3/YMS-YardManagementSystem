using FluentValidation;
using Yms.Core.Dtos.Yards;

namespace Yms.Application.Validation;

/// <summary>
/// Validator for CreateYardRequestDto ensuring proper yard data.
/// </summary>
public sealed class CreateYardRequestDtoValidator : AbstractValidator<CreateYardRequestDto>
{
    public CreateYardRequestDtoValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty()
            .MaximumLength(200);

        RuleFor(x => x.Address)
            .MaximumLength(500);
    }
}
