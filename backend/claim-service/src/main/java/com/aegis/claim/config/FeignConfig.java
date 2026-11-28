package com.aegis.claim.config;

import feign.RequestInterceptor;
import feign.RequestTemplate;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Configuration
public class FeignConfig implements RequestInterceptor {

    @Override
    public void apply(RequestTemplate template) {
        ServletRequestAttributes attributes = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
        if (attributes != null) {
            HttpServletRequest request = attributes.getRequest();
            String userLogin = request.getHeader("X-Auth-User-Login");
            String userRole = request.getHeader("X-Auth-User-Role");
            if (userLogin != null && !userLogin.isEmpty()) {
                template.header("X-Auth-User-Login", userLogin);
            }
            if (userRole != null && !userRole.isEmpty()) {
                template.header("X-Auth-User-Role", userRole);
            }
        }
    }
}
