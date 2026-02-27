using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Options;
using Yms.Core.Interfaces;
using Yms.Core.Settings;

namespace Yms.Infrastructure.Email;

public sealed class SmtpEmailSender : IEmailSender
{
    private readonly SmtpSettings _settings;

    public SmtpEmailSender(IOptions<SmtpSettings> settings)
    {
        _settings = settings?.Value ?? throw new ArgumentNullException(nameof(settings));
    }

    public async Task SendAsync(string toEmail, string subject, string body, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_settings.Host)) throw new InvalidOperationException("SMTP Host is not configured.");
        if (string.IsNullOrWhiteSpace(_settings.Username)) throw new InvalidOperationException("SMTP Username is not configured.");
        if (string.IsNullOrWhiteSpace(_settings.Password)) throw new InvalidOperationException("SMTP Password is not configured.");
        if (string.IsNullOrWhiteSpace(_settings.FromEmail)) throw new InvalidOperationException("SMTP FromEmail is not configured.");

        using var message = new MailMessage
        {
            From = new MailAddress(_settings.FromEmail, _settings.FromName),
            Subject = subject,
            Body = body,
            IsBodyHtml = false
        };
        message.To.Add(new MailAddress(toEmail));

        using var client = new SmtpClient(_settings.Host, _settings.Port)
        {
            EnableSsl = _settings.EnableSsl,
            Credentials = new NetworkCredential(_settings.Username, _settings.Password)
        };

        cancellationToken.ThrowIfCancellationRequested();
        await client.SendMailAsync(message, cancellationToken);
    }
}
