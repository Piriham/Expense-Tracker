package com.saswat.Datascience_service.utils;

import org.springframework.stereotype.Component;

import java.util.regex.Matcher;
import java.util.regex.Pattern;


@Component
public class MessagesUtil {

    private static final String[] WORDS_TO_SEARCH = {"spent", "bank", "card"};

    private static final Pattern PATTERN = Pattern.compile(
            "\\b(" + String.join("|", WORDS_TO_SEARCH) + ")\\b",
            Pattern.CASE_INSENSITIVE
    );

    public boolean isBankSms(String message) {
        if (message == null || message.isEmpty()) {
            return false;
        }
        Matcher matcher = PATTERN.matcher(message);
        return matcher.find();
    }
}
