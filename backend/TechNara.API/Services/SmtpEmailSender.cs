using System.Net;
using System.Net.Mail;

namespace TechNara.API.Services;

public sealed class SmtpEmailSender(IConfiguration configuration) : IEmailSender
{
    private string? Host => configuration["Email:SmtpHost"];
    private string? From => configuration["Email:FromAddress"];
    public bool IsConfigured => !string.IsNullOrWhiteSpace(Host) && !string.IsNullOrWhiteSpace(From);

    public async Task SendAsync(string recipient, string subject, string htmlBody)
    {
        if (!IsConfigured)
            throw new InvalidOperationException("Configure Email:SmtpHost and Email:FromAddress before sending email.");

        var port = configuration.GetValue("Email:SmtpPort", 587);
        using var client = new SmtpClient(Host, port)
        {
            EnableSsl = configuration.GetValue("Email:EnableSsl", true)
        };
        var username = configuration["Email:Username"];
        var password = configuration["Email:Password"];
        if (!string.IsNullOrWhiteSpace(username))
            client.Credentials = new NetworkCredential(username, password);

        using var message = new MailMessage(From!, recipient, subject, htmlBody)
        {
            IsBodyHtml = true
        };
        await client.SendMailAsync(message);
    }
}
